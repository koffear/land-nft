// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {LandFixture} from "./LandFixture.sol";
import {LandRegistry} from "../src/LandRegistry.sol";
import {VNDSettlementToken} from "../src/VNDSettlementToken.sol";
import {LandEscrow} from "../src/LandEscrow.sol";

/// @dev Random sequences of every escrow action plus bank, time and restriction changes.
/// Reverting actions are discarded by the fuzzer; the invariants below run after each step.
contract EscrowHandler is Test {
    uint256 private constant MAX_PRICE = 1e12;
    uint256 private constant MAX_TAX = 1e9;
    uint256 private constant RECENT_DEALS = 3;
    uint256 private constant MAX_TIME_STEP = 3 days;

    struct Actors {
        address alice;
        address bob;
        address coHolder;
        address officer;
        address approver;
        address notary;
        address taxOfficer;
        address bank;
        address lender;
        address enforcer;
        address arbiter;
        address treasury;
    }

    LandRegistry public immutable registry;
    VNDSettlementToken public immutable vnd;
    LandEscrow public immutable escrow;
    Actors private _a;
    uint256[] private _tokens;

    uint256 public ghostLocked;
    uint256 public ghostPaidOut;
    uint256 public dealCount;
    uint256 private _refNonce;
    mapping(uint256 dealId => LandEscrow.State) public terminalStateSeen;

    constructor(LandRegistry registry_, VNDSettlementToken vnd_, LandEscrow escrow_, Actors memory actors, uint256[] memory tokens_) {
        registry = registry_;
        vnd = vnd_;
        escrow = escrow_;
        _a = actors;
        _tokens = tokens_;
    }

    function tokens() external view returns (uint256[] memory) {
        return _tokens;
    }

    // ------------------------------------------------------------------ actions

    function createDeal(uint256 tokenSeed, uint256 priceSeed, uint256 depositSeed) external {
        uint256 tokenId = _tokens[tokenSeed % _tokens.length];
        address holder = registry.ownerOf(tokenId);
        address buyer = holder == _a.alice ? _a.bob : _a.alice;
        uint256 price = bound(priceSeed, 1, MAX_PRICE);
        uint256 deposit = bound(depositSeed, 1, price);
        vm.prank(holder);
        dealCount = escrow.createDeal(
            tokenId, buyer, price, deposit, uint64(block.timestamp + 7 days), uint64(block.timestamp + 30 days), keccak256(abi.encode(priceSeed))
        );
        _observe();
    }

    /// @dev Performs whichever main-path step comes next for the chosen deal.
    function advance(uint256 dealSeed, uint256 amountSeed) external {
        (uint256 dealId, LandEscrow.Terms memory t) = _pick(dealSeed);
        LandEscrow.Deal memory deal = escrow.dealOf(dealId);
        LandEscrow.State state = deal.state;
        if (state == LandEscrow.State.CREATED) {
            if (deal.consentsLeft != 0) _consent(dealId, t);
            else _placeDeposit(dealId, t);
        } else if (state == LandEscrow.State.DEPOSITED) {
            _fund(dealId, t);
        } else if (state == LandEscrow.State.FUNDED) {
            bool mortgaged = registry.parcelOf(t.tokenId).mortgagee != address(0);
            if (mortgaged && !deal.mortgage.committed) _commit(dealId, t, amountSeed);
            else _notarize(dealId);
        } else if (state == LandEscrow.State.NOTARIZED) {
            _taxNotice(dealId, amountSeed, amountSeed >> 128);
        } else if (state == LandEscrow.State.TAX_NOTICED) {
            _pay(dealId, t, !deal.tax.sellerPaid && deal.tax.sellerTax != 0);
        } else if (state == LandEscrow.State.TAX_PAID) {
            _submit(dealId);
        } else {
            _settle(dealId);
        }
        _observe();
    }

    function consent(uint256 dealSeed) external {
        (uint256 dealId, LandEscrow.Terms memory t) = _pick(dealSeed);
        _consent(dealId, t);
        _observe();
    }

    function placeDeposit(uint256 dealSeed) external {
        (uint256 dealId, LandEscrow.Terms memory t) = _pick(dealSeed);
        _placeDeposit(dealId, t);
        _observe();
    }

    function fundBalance(uint256 dealSeed) external {
        (uint256 dealId, LandEscrow.Terms memory t) = _pick(dealSeed);
        _fund(dealId, t);
        _observe();
    }

    function commitRelease(uint256 dealSeed, uint256 payoffSeed) external {
        (uint256 dealId, LandEscrow.Terms memory t) = _pick(dealSeed);
        _commit(dealId, t, payoffSeed);
        _observe();
    }

    function notarize(uint256 dealSeed) external {
        (uint256 dealId,) = _pick(dealSeed);
        _notarize(dealId);
        _observe();
    }

    function taxNotice(uint256 dealSeed, uint256 sellerSeed, uint256 buyerSeed) external {
        (uint256 dealId,) = _pick(dealSeed);
        _taxNotice(dealId, sellerSeed, buyerSeed);
        _observe();
    }

    function payObligation(uint256 dealSeed, bool bySeller) external {
        (uint256 dealId, LandEscrow.Terms memory t) = _pick(dealSeed);
        _pay(dealId, t, bySeller);
        _observe();
    }

    function submitRegistration(uint256 dealSeed) external {
        (uint256 dealId,) = _pick(dealSeed);
        _submit(dealId);
        _observe();
    }

    function approveAndSettle(uint256 dealSeed) external {
        (uint256 dealId,) = _pick(dealSeed);
        _settle(dealId);
        _observe();
    }

    function rejectRegistration(uint256 dealSeed) external {
        (uint256 dealId,) = _pick(dealSeed);
        vm.prank(_a.approver);
        escrow.rejectRegistration(dealId, keccak256("reason"));
        _observe();
    }

    function withdrawOffer(uint256 dealSeed, bool bySeller) external {
        (uint256 dealId, LandEscrow.Terms memory t) = _pick(dealSeed);
        vm.prank(bySeller ? t.seller : t.buyer);
        escrow.withdrawOffer(dealId);
        _observe();
    }

    function claimTimeout(uint256 dealSeed, bool bySeller) external {
        (uint256 dealId, LandEscrow.Terms memory t) = _pick(dealSeed);
        vm.prank(bySeller ? t.seller : t.buyer);
        escrow.claimTimeout(dealId);
        _observe();
    }

    function voteCancel(uint256 dealSeed, bool bySeller, uint256 shareSeed) external {
        (uint256 dealId, LandEscrow.Terms memory t) = _pick(dealSeed);
        vm.prank(bySeller ? t.seller : t.buyer);
        // Few distinct shares so both sides sometimes agree.
        escrow.voteCancel(dealId, (shareSeed % 3) * t.deposit / 2);
        _observe();
    }

    function cancelNotarized(uint256 dealSeed, uint256 shareSeed) external {
        (uint256 dealId, LandEscrow.Terms memory t) = _pick(dealSeed);
        vm.prank(_a.notary);
        escrow.attestContractCancelled(dealId, bound(shareSeed, 0, t.deposit), keccak256("cancel"));
        _observe();
    }

    function openDispute(uint256 dealSeed, bool bySeller) external {
        (uint256 dealId, LandEscrow.Terms memory t) = _pick(dealSeed);
        vm.prank(bySeller ? t.seller : t.buyer);
        escrow.openDispute(dealId, keccak256("claim"));
        _observe();
    }

    function resolveDispute(uint256 dealSeed, bool resume, uint256 shareSeed) external {
        (uint256 dealId,) = _pick(dealSeed);
        uint256 share = resume ? 0 : bound(shareSeed, 0, escrow.dealOf(dealId).held);
        vm.prank(_a.arbiter);
        escrow.resolveDispute(dealId, resume, share, keccak256("ruling"));
        _observe();
    }

    function payout(uint256 accountSeed, uint256 amountSeed) external {
        address[4] memory accounts = [_a.alice, _a.bob, _a.treasury, _a.lender];
        address account = accounts[accountSeed % accounts.length];
        uint256 balance = vnd.balanceOf(account);
        if (balance == 0) return;
        uint256 amount = bound(amountSeed, 1, balance);
        ghostPaidOut += amount;
        vm.prank(_a.bank);
        vnd.payout(account, amount, _nextRef());
    }

    function toggleSeizure(uint256 tokenSeed) external {
        uint256 tokenId = _tokens[tokenSeed % _tokens.length];
        uint32 seizure = registry.SEIZURE();
        bool imposed = registry.parcelOf(tokenId).restrictions & seizure != 0;
        vm.prank(_a.enforcer);
        registry.setRestriction(tokenId, seizure, !imposed, keccak256("basis"));
    }

    function passTime(uint256 secondsSeed) external {
        vm.warp(block.timestamp + bound(secondsSeed, 1, MAX_TIME_STEP));
    }

    // ------------------------------------------------------------------ helpers

    function _consent(uint256 dealId, LandEscrow.Terms memory t) private {
        vm.prank(_a.coHolder);
        escrow.consent(dealId, t.termsHash);
    }

    function _placeDeposit(uint256 dealId, LandEscrow.Terms memory t) private {
        _lock(t.buyer, t.deposit);
        vm.prank(t.buyer);
        escrow.placeDeposit(dealId, t.price, t.termsHash);
    }

    function _fund(uint256 dealId, LandEscrow.Terms memory t) private {
        _lock(t.buyer, t.price - t.deposit);
        vm.prank(t.buyer);
        escrow.fundBalance(dealId);
    }

    function _commit(uint256 dealId, LandEscrow.Terms memory t, uint256 payoffSeed) private {
        vm.prank(_a.lender);
        escrow.commitMortgageRelease(dealId, bound(payoffSeed, 0, t.price), keccak256("release"));
    }

    function _notarize(uint256 dealId) private {
        vm.prank(_a.notary);
        escrow.attestNotarized(dealId, keccak256("contract"));
    }

    function _taxNotice(uint256 dealId, uint256 sellerSeed, uint256 buyerSeed) private {
        uint256 sellerTax = sellerSeed % 3 == 0 ? 0 : bound(sellerSeed, 1, MAX_TAX);
        uint256 buyerFee = buyerSeed % 3 == 0 ? 0 : bound(buyerSeed, 1, MAX_TAX);
        vm.prank(_a.taxOfficer);
        escrow.attestTaxNotice(dealId, sellerTax, buyerFee, keccak256("notice"));
    }

    function _pay(uint256 dealId, LandEscrow.Terms memory t, bool bySeller) private {
        LandEscrow.TaxObligations memory tax = escrow.dealOf(dealId).tax;
        address payer = bySeller ? t.seller : t.buyer;
        _lock(payer, bySeller ? tax.sellerTax : tax.buyerFee);
        vm.prank(payer);
        escrow.payObligation(dealId);
    }

    function _submit(uint256 dealId) private {
        vm.prank(_a.officer);
        escrow.submitRegistration(dealId, keccak256("cert"), keccak256("record"), new bytes32[](0));
    }

    function _settle(uint256 dealId) private {
        vm.prank(_a.approver);
        escrow.approveAndSettle(dealId, keccak256("registry-ref"));
    }

    function _pick(uint256 dealSeed) private view returns (uint256 dealId, LandEscrow.Terms memory terms) {
        vm.assume(dealCount != 0);
        // Favour the newest deals so random sequences reach the late states, not only dead deals.
        uint256 back = dealSeed % RECENT_DEALS;
        dealId = dealCount > back ? dealCount - back : dealCount;
        terms = escrow.dealOf(dealId).terms;
    }

    function _lock(address account, uint256 amount) private {
        if (amount == 0) return;
        ghostLocked += amount;
        vm.prank(_a.bank);
        vnd.lock(account, amount, _nextRef());
        vm.prank(account);
        vnd.approve(address(escrow), type(uint256).max);
    }

    function _nextRef() private returns (bytes32) {
        return keccak256(abi.encode("invariant-ref", ++_refNonce));
    }

    function _observe() private {
        for (uint256 id = 1; id <= dealCount; ++id) {
            LandEscrow.State state = escrow.dealOf(id).state;
            bool terminal = state == LandEscrow.State.SETTLED || state == LandEscrow.State.REFUNDED;
            if (terminal && terminalStateSeen[id] == LandEscrow.State.NONE) terminalStateSeen[id] = state;
        }
    }
}

contract EscrowInvariantsTest is LandFixture {
    EscrowHandler internal handler;

    function setUp() public override {
        super.setUp();
        uint256[] memory tokens = new uint256[](3);
        tokens[0] = _mintPlain("DEMO-0001");
        tokens[1] = _mintParcel("DEMO-0002", seller, _oneCoHolder(), 0);
        tokens[2] = _mintPlain("DEMO-0003");
        vm.prank(enforcer);
        registry.registerMortgage(tokens[2], lender, BASIS);

        EscrowHandler.Actors memory actors = EscrowHandler.Actors({
            alice: seller,
            bob: buyer,
            coHolder: coHolder,
            officer: officer,
            approver: approver,
            notary: notary,
            taxOfficer: taxOfficer,
            bank: bank,
            lender: lender,
            enforcer: enforcer,
            arbiter: arbiter,
            treasury: treasury
        });
        handler = new EscrowHandler(registry, vnd, escrow, actors, tokens);
        targetContract(address(handler));
    }

    function invariant_EscrowBalanceEqualsMoneyHeldForOpenDeals() public view {
        uint256 held;
        for (uint256 id = 1; id <= handler.dealCount(); ++id) {
            LandEscrow.Deal memory deal = escrow.dealOf(id);
            if (_isClosed(deal.state)) assertEq(deal.held, 0, "closed deal still holds money");
            held += deal.held;
        }
        assertEq(vnd.balanceOf(address(escrow)), held);
    }

    function invariant_AtMostOneLockedDealPerParcel() public view {
        uint256[] memory tokens = handler.tokens();
        for (uint256 t; t < tokens.length; ++t) {
            uint256 lockedDeal;
            uint256 count;
            for (uint256 id = 1; id <= handler.dealCount(); ++id) {
                LandEscrow.Deal memory deal = escrow.dealOf(id);
                if (deal.terms.tokenId == tokens[t] && _locksParcel(deal.state)) {
                    lockedDeal = id;
                    ++count;
                }
            }
            assertLe(count, 1, "two deals lock one parcel");
            assertEq(registry.parcelOf(tokens[t]).activeDeal, lockedDeal, "registry lock out of sync");
        }
    }

    function invariant_OnlyBankChangesTotalReceipts() public view {
        assertEq(vnd.totalSupply(), handler.ghostLocked() - handler.ghostPaidOut());
    }

    function invariant_ClosedDealsNeverChangeState() public view {
        for (uint256 id = 1; id <= handler.dealCount(); ++id) {
            LandEscrow.State seen = handler.terminalStateSeen(id);
            if (seen != LandEscrow.State.NONE) assertEq(uint8(escrow.dealOf(id).state), uint8(seen));
        }
    }

    function _isClosed(LandEscrow.State state) private pure returns (bool) {
        return state == LandEscrow.State.SETTLED || state == LandEscrow.State.REFUNDED;
    }

    function _locksParcel(LandEscrow.State state) private pure returns (bool) {
        return (state >= LandEscrow.State.DEPOSITED && state <= LandEscrow.State.REGISTERING)
            || state == LandEscrow.State.DISPUTED;
    }
}
