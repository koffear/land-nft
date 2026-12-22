// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IdentityRegistry} from "./IdentityRegistry.sol";
import {LandRegistry} from "./LandRegistry.sol";

/// @notice Holds the buyer's frozen-VND receipts until the registration approver signs. Money and
/// the parcel record change hands in that one transaction (delivery versus payment).
/// @dev No admin path moves receipts or records: every exit is a state transition below.
contract LandEscrow is AccessControl, ReentrancyGuard {
    using SafeERC20 for IERC20;

    bytes32 public constant NOTARY_ROLE = keccak256("NOTARY_ROLE");
    bytes32 public constant TAX_ROLE = keccak256("TAX_ROLE");
    bytes32 public constant OFFICER_ROLE = keccak256("OFFICER_ROLE");
    bytes32 public constant APPROVER_ROLE = keccak256("APPROVER_ROLE");
    bytes32 public constant ARBITER_ROLE = keccak256("ARBITER_ROLE");

    enum State {
        NONE,
        CREATED,
        DEPOSITED,
        FUNDED,
        NOTARIZED,
        TAX_NOTICED,
        TAX_PAID,
        REGISTERING,
        SETTLED,
        REFUNDED,
        DISPUTED
    }

    enum ConsentStatus {
        NOT_REQUIRED,
        PENDING,
        GIVEN
    }

    struct Terms {
        uint256 tokenId;
        address seller;
        address buyer;
        uint256 price;
        uint256 deposit;
        uint64 fundBy;
        uint64 notarizeBy;
        bytes32 termsHash;
    }

    struct MortgageRelease {
        address lender;
        uint256 payoff;
        bytes32 releaseHash;
        bool committed;
    }

    struct TaxObligations {
        uint256 sellerTax;
        uint256 buyerFee;
        bytes32 noticeHash;
        bool sellerPaid;
        bool buyerPaid;
    }

    struct RegistrationSubmission {
        address officer;
        bytes32 newCertHash;
        bytes32 newRecordHash;
        bytes32[] newCoHolders;
    }

    /// @dev A vote counts only while `stateEpoch` is unchanged, so any state change voids it.
    struct CancelVotes {
        uint256 sellerShareBySeller;
        uint256 sellerShareByBuyer;
        uint64 sellerEpoch;
        uint64 buyerEpoch;
    }

    struct Deal {
        Terms terms;
        State state;
        State stateBeforeDispute;
        uint64 stateEpoch;
        uint256 held;
        uint256 consentsLeft;
        MortgageRelease mortgage;
        TaxObligations tax;
        RegistrationSubmission registration;
        CancelVotes votes;
    }

    LandRegistry public immutable landRegistry;
    IdentityRegistry public immutable identityRegistry;
    IERC20 public immutable vndToken;
    address public immutable treasury;

    uint256 private _nextDealId = 1;
    mapping(uint256 dealId => Deal) private _deals;
    mapping(uint256 dealId => mapping(bytes32 identityId => ConsentStatus)) private _consents;

    event DealCreated(uint256 indexed dealId, uint256 indexed tokenId, address indexed seller, address buyer, uint256 price, bytes32 termsHash);
    event Consented(uint256 indexed dealId, address indexed by);
    event StateChanged(uint256 indexed dealId, State state, address indexed actor, bytes32 evidenceHash);
    event ObligationPaid(uint256 indexed dealId, address indexed payer, uint256 amount, bytes32 taxNoticeHash);
    event MortgageReleaseCommitted(uint256 indexed dealId, address indexed lender, uint256 payoff, bytes32 releaseHash);
    event CancelVoted(uint256 indexed dealId, address indexed by, uint256 sellerShare);
    event Settled(uint256 indexed dealId, uint256 indexed tokenId, address seller, address buyer, uint256 toSeller, uint256 toLender);
    event Refunded(uint256 indexed dealId, uint256 toBuyer, uint256 toSeller, bytes32 reasonHash);

    error BadState(State current);
    error NotParty();
    error InvalidInput();
    error NotVerified(address wallet);
    error MissingConsent(uint256 left);
    error TermsMismatch();
    error NotYet();
    error TooLate();
    error SamePerson();
    error MortgageNotReleased();

    constructor(address admin, LandRegistry landRegistry_, IERC20 vndToken_, address treasury_) {
        if (
            admin == address(0) || address(landRegistry_) == address(0) || address(vndToken_) == address(0)
                || treasury_ == address(0)
        ) revert InvalidInput();
        landRegistry = landRegistry_;
        identityRegistry = landRegistry_.identityRegistry();
        vndToken = vndToken_;
        treasury = treasury_;
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
    }

    // ---------------------------------------------------------------- offer and consent

    function createDeal(
        uint256 tokenId,
        address buyer,
        uint256 price,
        uint256 deposit,
        uint64 fundBy,
        uint64 notarizeBy,
        bytes32 termsHash
    ) external returns (uint256 dealId) {
        _checkNewDeal(tokenId, buyer, price, deposit, fundBy, notarizeBy, termsHash);
        dealId = _nextDealId++;
        Deal storage deal = _deals[dealId];
        Terms storage terms = deal.terms;
        terms.tokenId = tokenId;
        terms.seller = msg.sender;
        terms.buyer = buyer;
        terms.price = price;
        terms.deposit = deposit;
        terms.fundBy = fundBy;
        terms.notarizeBy = notarizeBy;
        terms.termsHash = termsHash;
        deal.consentsLeft = _requireCoHolderConsents(dealId, tokenId);
        emit DealCreated(dealId, tokenId, msg.sender, buyer, price, termsHash);
        _setState(dealId, deal, State.CREATED, termsHash);
    }

    function _checkNewDeal(
        uint256 tokenId,
        address buyer,
        uint256 price,
        uint256 deposit,
        uint64 fundBy,
        uint64 notarizeBy,
        bytes32 termsHash
    ) private view {
        if (landRegistry.ownerOf(tokenId) != msg.sender) revert NotParty();
        if (!identityRegistry.isVerified(msg.sender)) revert NotVerified(msg.sender);
        if (!identityRegistry.canReceive(buyer)) revert NotVerified(buyer);
        if (identityRegistry.identityOf(buyer) == identityRegistry.identityOf(msg.sender)) revert InvalidInput();
        if (deposit == 0 || deposit > price || termsHash == bytes32(0)) revert InvalidInput();
        if (fundBy <= block.timestamp || notarizeBy <= fundBy) revert InvalidInput();
        landRegistry.requireTradable(tokenId, true);
    }

    /// @dev Who must consent comes from the land record, never from the seller.
    function _requireCoHolderConsents(uint256 dealId, uint256 tokenId) private returns (uint256 required) {
        bytes32[] memory coHolders = landRegistry.coHoldersOf(tokenId);
        bytes32 sellerIdentity = identityRegistry.identityOf(msg.sender);
        for (uint256 i; i < coHolders.length; ++i) {
            if (coHolders[i] == sellerIdentity) continue;
            _consents[dealId][coHolders[i]] = ConsentStatus.PENDING;
            ++required;
        }
    }

    function consent(uint256 dealId, bytes32 termsHash) external {
        Deal storage deal = _dealIn(dealId, State.CREATED);
        if (termsHash != deal.terms.termsHash) revert TermsMismatch();
        if (!identityRegistry.isVerified(msg.sender)) revert NotVerified(msg.sender);
        bytes32 identityId = identityRegistry.identityOf(msg.sender);
        if (_consents[dealId][identityId] != ConsentStatus.PENDING) revert NotParty();
        _consents[dealId][identityId] = ConsentStatus.GIVEN;
        deal.consentsLeft -= 1;
        emit Consented(dealId, msg.sender);
    }

    // ---------------------------------------------------------------- funding

    function placeDeposit(uint256 dealId, uint256 expectedPrice, bytes32 expectedTerms) external nonReentrant {
        Deal storage deal = _dealIn(dealId, State.CREATED);
        Terms storage terms = deal.terms;
        if (msg.sender != terms.buyer) revert NotParty();
        if (deal.consentsLeft != 0) revert MissingConsent(deal.consentsLeft);
        if (block.timestamp >= terms.fundBy) revert TooLate();
        if (expectedPrice != terms.price || expectedTerms != terms.termsHash) revert TermsMismatch();
        if (landRegistry.ownerOf(terms.tokenId) != terms.seller) revert InvalidInput();
        if (!identityRegistry.canReceive(terms.buyer)) revert NotVerified(terms.buyer);
        landRegistry.requireTradable(terms.tokenId, true);

        deal.held = terms.deposit;
        _setState(dealId, deal, State.DEPOSITED, terms.termsHash);
        landRegistry.lockForDeal(terms.tokenId, dealId);
        vndToken.safeTransferFrom(msg.sender, address(this), terms.deposit);
    }

    function fundBalance(uint256 dealId) external nonReentrant {
        Deal storage deal = _dealIn(dealId, State.DEPOSITED);
        Terms storage terms = deal.terms;
        if (msg.sender != terms.buyer) revert NotParty();
        if (block.timestamp >= terms.fundBy) revert TooLate();
        uint256 balance = terms.price - terms.deposit;
        deal.held += balance;
        _setState(dealId, deal, State.FUNDED, bytes32(0));
        vndToken.safeTransferFrom(msg.sender, address(this), balance);
    }

    /// @dev Only the lender registered on the parcel can commit, so nobody else can claim the payoff.
    function commitMortgageRelease(uint256 dealId, uint256 payoff, bytes32 releaseHash) external {
        Deal storage deal = _deals[dealId];
        if (deal.state != State.DEPOSITED && deal.state != State.FUNDED) revert BadState(deal.state);
        address mortgagee = landRegistry.parcelOf(deal.terms.tokenId).mortgagee;
        if (mortgagee == address(0) || msg.sender != mortgagee) revert NotParty();
        if (payoff > deal.terms.price || releaseHash == bytes32(0) || deal.mortgage.committed) revert InvalidInput();
        deal.mortgage = MortgageRelease(msg.sender, payoff, releaseHash, true);
        emit MortgageReleaseCommitted(dealId, msg.sender, payoff, releaseHash);
    }

    // ---------------------------------------------------------------- notary and tax

    function attestNotarized(uint256 dealId, bytes32 contractHash) external onlyRole(NOTARY_ROLE) {
        Deal storage deal = _dealIn(dealId, State.FUNDED);
        if (contractHash == bytes32(0)) revert InvalidInput();
        if (block.timestamp >= deal.terms.notarizeBy) revert TooLate();
        landRegistry.requireTradable(deal.terms.tokenId, true);
        address mortgagee = landRegistry.parcelOf(deal.terms.tokenId).mortgagee;
        if (mortgagee != address(0) && !(deal.mortgage.committed && deal.mortgage.lender == mortgagee)) {
            revert MortgageNotReleased();
        }
        _setState(dealId, deal, State.NOTARIZED, contractHash);
    }

    /// @dev Amounts come from the tax authority's notice. Full exemption skips TAX_NOTICED.
    function attestTaxNotice(uint256 dealId, uint256 sellerTax, uint256 buyerFee, bytes32 noticeHash)
        external
        onlyRole(TAX_ROLE)
    {
        Deal storage deal = _dealIn(dealId, State.NOTARIZED);
        if (noticeHash == bytes32(0)) revert InvalidInput();
        deal.tax.sellerTax = sellerTax;
        deal.tax.buyerFee = buyerFee;
        deal.tax.noticeHash = noticeHash;
        State next = sellerTax == 0 && buyerFee == 0 ? State.TAX_PAID : State.TAX_NOTICED;
        _setState(dealId, deal, next, noticeHash);
    }

    /// @dev Each side pays its own obligation with its own receipts, straight to the treasury.
    /// The purchase money held for the deal is never used.
    function payObligation(uint256 dealId) external nonReentrant {
        Deal storage deal = _dealIn(dealId, State.TAX_NOTICED);
        TaxObligations storage tax = deal.tax;
        uint256 amount = 0;
        if (msg.sender == deal.terms.seller) {
            if (tax.sellerPaid || tax.sellerTax == 0) revert InvalidInput();
            tax.sellerPaid = true;
            amount = tax.sellerTax;
        } else if (msg.sender == deal.terms.buyer) {
            if (tax.buyerPaid || tax.buyerFee == 0) revert InvalidInput();
            tax.buyerPaid = true;
            amount = tax.buyerFee;
        } else {
            revert NotParty();
        }
        emit ObligationPaid(dealId, msg.sender, amount, tax.noticeHash);
        if ((tax.sellerTax == 0 || tax.sellerPaid) && (tax.buyerFee == 0 || tax.buyerPaid)) {
            _setState(dealId, deal, State.TAX_PAID, tax.noticeHash);
        }
        vndToken.safeTransferFrom(msg.sender, address(this), amount);
        vndToken.safeTransfer(treasury, amount);
    }

    // ---------------------------------------------------------------- registration and settlement

    function submitRegistration(
        uint256 dealId,
        bytes32 newCertHash,
        bytes32 newRecordHash,
        bytes32[] calldata newCoHolders
    ) external onlyRole(OFFICER_ROLE) {
        Deal storage deal = _dealIn(dealId, State.TAX_PAID);
        if (newCertHash == bytes32(0) || newRecordHash == bytes32(0)) revert InvalidInput();
        deal.registration = RegistrationSubmission(msg.sender, newCertHash, newRecordHash, newCoHolders);
        _setState(dealId, deal, State.REGISTERING, newRecordHash);
    }

    /// @dev Atomic DvP: holder change, mortgage release, lender payoff and seller payment happen
    /// here or not at all. LandRegistry.settleSale re-checks restrictions and buyer eligibility.
    function approveAndSettle(uint256 dealId, bytes32 registryRef) external onlyRole(APPROVER_ROLE) nonReentrant {
        Deal storage deal = _dealIn(dealId, State.REGISTERING);
        if (registryRef == bytes32(0)) revert InvalidInput();
        RegistrationSubmission storage registration = deal.registration;
        if (msg.sender == registration.officer) revert SamePerson();
        Terms storage terms = deal.terms;
        bool released = deal.mortgage.committed;
        uint256 toLender = released ? deal.mortgage.payoff : 0;
        uint256 toSeller = deal.held - toLender;
        deal.held = 0;
        _setState(dealId, deal, State.SETTLED, registryRef);

        landRegistry.settleSale(
            terms.tokenId,
            terms.buyer,
            registration.newCertHash,
            registration.newRecordHash,
            registration.newCoHolders,
            released,
            registryRef
        );
        if (toLender != 0) vndToken.safeTransfer(deal.mortgage.lender, toLender);
        if (toSeller != 0) vndToken.safeTransfer(terms.seller, toSeller);
        emit Settled(dealId, terms.tokenId, terms.seller, terms.buyer, toSeller, toLender);
    }

    function rejectRegistration(uint256 dealId, bytes32 reasonHash) external onlyRole(APPROVER_ROLE) nonReentrant {
        Deal storage deal = _deals[dealId];
        if (deal.state == State.REGISTERING) {
            if (msg.sender == deal.registration.officer) revert SamePerson();
        } else if (deal.state != State.TAX_PAID) {
            revert BadState(deal.state);
        }
        if (reasonHash == bytes32(0)) revert InvalidInput();
        _refund(dealId, deal, deal.held, 0, reasonHash);
    }

    // ---------------------------------------------------------------- exits

    function withdrawOffer(uint256 dealId) external nonReentrant {
        Deal storage deal = _dealIn(dealId, State.CREATED);
        _requireParty(deal.terms);
        _refund(dealId, deal, 0, 0, bytes32(0));
    }

    /// @dev Past fundBy the buyer failed to pay: the deposit goes to the seller.
    /// Past notarizeBy the contract was never notarized: the buyer gets everything back.
    function claimTimeout(uint256 dealId) external nonReentrant {
        Deal storage deal = _deals[dealId];
        _requireParty(deal.terms);
        if (deal.state == State.DEPOSITED) {
            if (block.timestamp < deal.terms.fundBy) revert NotYet();
            _refund(dealId, deal, 0, deal.held, bytes32(0));
        } else if (deal.state == State.FUNDED) {
            if (block.timestamp < deal.terms.notarizeBy) revert NotYet();
            _refund(dealId, deal, deal.held, 0, bytes32(0));
        } else {
            revert BadState(deal.state);
        }
    }

    function voteCancel(uint256 dealId, uint256 sellerShare) external nonReentrant {
        Deal storage deal = _deals[dealId];
        if (deal.state != State.DEPOSITED && deal.state != State.FUNDED) revert BadState(deal.state);
        Terms storage terms = deal.terms;
        _requireParty(terms);
        if (sellerShare > terms.deposit) revert InvalidInput();
        CancelVotes storage votes = deal.votes;
        if (msg.sender == terms.seller) {
            votes.sellerShareBySeller = sellerShare;
            votes.sellerEpoch = deal.stateEpoch;
        } else {
            votes.sellerShareByBuyer = sellerShare;
            votes.buyerEpoch = deal.stateEpoch;
        }
        emit CancelVoted(dealId, msg.sender, sellerShare);
        bool bothCurrent = votes.sellerEpoch == deal.stateEpoch && votes.buyerEpoch == deal.stateEpoch;
        if (bothCurrent && votes.sellerShareBySeller == votes.sellerShareByBuyer) {
            _refund(dealId, deal, deal.held - sellerShare, sellerShare, bytes32(0));
        }
    }

    function attestContractCancelled(uint256 dealId, uint256 sellerShare, bytes32 cancelDocHash)
        external
        onlyRole(NOTARY_ROLE)
        nonReentrant
    {
        Deal storage deal = _deals[dealId];
        State state = deal.state;
        if (state != State.NOTARIZED && state != State.TAX_NOTICED && state != State.TAX_PAID) revert BadState(state);
        if (sellerShare > deal.terms.deposit || cancelDocHash == bytes32(0)) revert InvalidInput();
        _refund(dealId, deal, deal.held - sellerShare, sellerShare, cancelDocHash);
    }

    /// @dev Not allowed from REGISTERING, so a buyer cannot freeze the money while the title moves.
    function openDispute(uint256 dealId, bytes32 claimHash) external {
        Deal storage deal = _deals[dealId];
        _requireParty(deal.terms);
        if (deal.state < State.DEPOSITED || deal.state > State.TAX_PAID) revert BadState(deal.state);
        if (claimHash == bytes32(0)) revert InvalidInput();
        deal.stateBeforeDispute = deal.state;
        _setState(dealId, deal, State.DISPUTED, claimHash);
    }

    function resolveDispute(uint256 dealId, bool resume, uint256 sellerShare, bytes32 rulingHash)
        external
        onlyRole(ARBITER_ROLE)
        nonReentrant
    {
        Deal storage deal = _dealIn(dealId, State.DISPUTED);
        if (rulingHash == bytes32(0)) revert InvalidInput();
        if (resume) {
            if (sellerShare != 0) revert InvalidInput();
            State previous = deal.stateBeforeDispute;
            deal.stateBeforeDispute = State.NONE;
            _setState(dealId, deal, previous, rulingHash);
        } else {
            if (sellerShare > deal.held) revert InvalidInput();
            _refund(dealId, deal, deal.held - sellerShare, sellerShare, rulingHash);
        }
    }

    // ---------------------------------------------------------------- reads

    function dealOf(uint256 dealId) external view returns (Deal memory) {
        return _deals[dealId];
    }

    /// @return True while the wallet's identity still has to consent to the deal.
    function mustConsent(uint256 dealId, address wallet) external view returns (bool) {
        bytes32 identityId = identityRegistry.identityOf(wallet);
        return identityId != bytes32(0) && _consents[dealId][identityId] == ConsentStatus.PENDING;
    }

    // ---------------------------------------------------------------- internals

    function _dealIn(uint256 dealId, State expected) private view returns (Deal storage deal) {
        deal = _deals[dealId];
        if (deal.state != expected) revert BadState(deal.state);
    }

    function _requireParty(Terms storage terms) private view {
        if (msg.sender != terms.seller && msg.sender != terms.buyer) revert NotParty();
    }

    function _setState(uint256 dealId, Deal storage deal, State next, bytes32 evidenceHash) private {
        deal.state = next;
        deal.stateEpoch += 1;
        emit StateChanged(dealId, next, msg.sender, evidenceHash);
    }

    /// @dev Every way into REFUNDED ends here and always emits Refunded, even for zero amounts.
    function _refund(uint256 dealId, Deal storage deal, uint256 toBuyer, uint256 toSeller, bytes32 reasonHash)
        private
    {
        bool parcelLocked = deal.state != State.CREATED;
        deal.held = 0;
        _setState(dealId, deal, State.REFUNDED, reasonHash);
        Terms storage terms = deal.terms;
        if (parcelLocked) landRegistry.unlockDeal(terms.tokenId);
        if (toBuyer != 0) vndToken.safeTransfer(terms.buyer, toBuyer);
        if (toSeller != 0) vndToken.safeTransfer(terms.seller, toSeller);
        emit Refunded(dealId, toBuyer, toSeller, reasonHash);
    }
}
