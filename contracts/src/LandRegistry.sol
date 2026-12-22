// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {IdentityRegistry} from "./IdentityRegistry.sol";

/// @notice Digital record of a land parcel that follows the land registration outcome.
/// Holders cannot move it: every change goes through a two-person proposal, a restriction
/// authority, or the escrow at the moment the registration approver signs.
contract LandRegistry is ERC721, AccessControl {
    bytes32 public constant OFFICER_ROLE = keccak256("OFFICER_ROLE");
    bytes32 public constant APPROVER_ROLE = keccak256("APPROVER_ROLE");
    bytes32 public constant RESTRICTION_ROLE = keccak256("RESTRICTION_ROLE");
    bytes32 public constant ESCROW_ROLE = keccak256("ESCROW_ROLE");

    uint32 public constant DISPUTE = 1 << 0;
    uint32 public constant SEIZURE = 1 << 1;
    uint32 public constant INJUNCTION = 1 << 2;
    uint32 public constant RECOVERY_DECISION = 1 << 3;
    uint32 public constant MORTGAGE = 1 << 4;
    uint32 public constant INFO_PLANNING = 1 << 8;
    uint32 public constant INFO_RECOVERY_NOTICE = 1 << 9;
    uint32 public constant BLOCKING_FLAGS = DISPUTE | SEIZURE | INJUNCTION | RECOVERY_DECISION;

    uint256 public constant MAX_CO_HOLDERS = 20;

    enum ChangeKind {
        MINT,
        UPDATE_RECORD,
        TRANSFER_NON_SALE,
        WALLET_RECOVERY,
        RETIRE
    }

    enum ProposalStatus {
        NONE,
        PENDING,
        APPROVED,
        REJECTED
    }

    struct Change {
        ChangeKind kind;
        uint256 tokenId;
        address to;
        bytes32 landKey;
        bytes32 certHash;
        bytes32 recordHash;
        uint64 termEnd;
        bytes32[] coHolders;
        bytes32 legalBasisHash;
    }

    struct Proposal {
        Change change;
        address proposer;
        uint64 version;
        ProposalStatus status;
    }

    struct Parcel {
        bytes32 landKey;
        bytes32 certHash;
        bytes32 recordHash;
        uint64 termEnd;
        uint64 version;
        uint32 restrictions;
        bool retired;
        address mortgagee;
        uint256 activeDeal;
    }

    IdentityRegistry public immutable identityRegistry;

    uint256 private _nextTokenId = 1;
    uint256 private _nextProposalId = 1;
    mapping(uint256 tokenId => Parcel) private _parcels;
    mapping(uint256 tokenId => bytes32[]) private _coHolders;
    mapping(bytes32 landKey => uint256 tokenId) private _tokenOfLand;
    mapping(uint256 proposalId => Proposal) private _proposals;

    event ChangeProposed(uint256 indexed proposalId, ChangeKind kind, uint256 indexed tokenId, address indexed proposer, bytes32 legalBasisHash);
    event ChangeApproved(uint256 indexed proposalId, ChangeKind kind, uint256 indexed tokenId, address indexed approver, bytes32 legalBasisHash);
    event ChangeRejected(uint256 indexed proposalId, address indexed approver, bytes32 reasonHash);
    event RecordMinted(uint256 indexed tokenId, bytes32 indexed landKey, address indexed holder);
    event RecordUpdated(uint256 indexed tokenId, uint64 version, bytes32 certHash, bytes32 recordHash);
    event RecordRetired(uint256 indexed tokenId, bytes32 indexed landKey);
    event RestrictionChanged(uint256 indexed tokenId, uint32 flag, bool imposed, bytes32 legalBasisHash, address indexed actor);
    event MortgageRegistered(uint256 indexed tokenId, address indexed lender, bytes32 legalBasisHash);
    event DealLockChanged(uint256 indexed tokenId, uint256 indexed dealId);

    error NotFreelyTransferable();
    error SamePerson();
    error AlreadyProcessed();
    error StaleProposal();
    error LandAlreadyRegistered();
    error NotVerified(address wallet);
    error Blocked(uint256 tokenId, uint32 restrictions);
    error InDeal(uint256 tokenId, uint256 dealId);
    error TermExpired();
    error InvalidInput();

    constructor(address admin, IdentityRegistry identityRegistry_) ERC721("Land Parcel Record", "LAND") {
        if (admin == address(0) || address(identityRegistry_) == address(0)) revert InvalidInput();
        identityRegistry = identityRegistry_;
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
    }

    // ---------------------------------------------------------------- two-person changes

    function propose(Change calldata change) external onlyRole(OFFICER_ROLE) returns (uint256 proposalId) {
        if (change.legalBasisHash == bytes32(0)) revert InvalidInput();
        _validateCoHolders(change.coHolders);
        uint64 version = 0;
        if (change.kind == ChangeKind.MINT) {
            if (
                change.tokenId != 0 || change.to == address(0) || change.landKey == bytes32(0)
                    || change.certHash == bytes32(0) || change.recordHash == bytes32(0)
            ) revert InvalidInput();
        } else {
            version = _live(change.tokenId).version;
            if (change.kind == ChangeKind.UPDATE_RECORD || change.kind == ChangeKind.TRANSFER_NON_SALE) {
                if (change.certHash == bytes32(0) || change.recordHash == bytes32(0)) revert InvalidInput();
            }
            if (change.kind == ChangeKind.TRANSFER_NON_SALE || change.kind == ChangeKind.WALLET_RECOVERY) {
                if (change.to == address(0)) revert InvalidInput();
            }
        }
        proposalId = _nextProposalId++;
        Proposal storage proposal = _proposals[proposalId];
        proposal.change = change;
        proposal.proposer = msg.sender;
        proposal.version = version;
        proposal.status = ProposalStatus.PENDING;
        emit ChangeProposed(proposalId, change.kind, change.tokenId, msg.sender, change.legalBasisHash);
    }

    function approveChange(uint256 proposalId) external onlyRole(APPROVER_ROLE) {
        Proposal storage proposal = _pendingForDecision(proposalId);
        Change storage change = proposal.change;
        if (change.kind != ChangeKind.MINT) {
            Parcel storage parcel = _live(change.tokenId);
            if (parcel.version != proposal.version) revert StaleProposal();
            if (parcel.activeDeal != 0) revert InDeal(change.tokenId, parcel.activeDeal);
        }
        proposal.status = ProposalStatus.APPROVED;
        emit ChangeApproved(proposalId, change.kind, change.tokenId, msg.sender, change.legalBasisHash);

        if (change.kind == ChangeKind.MINT) _applyMint(change);
        else if (change.kind == ChangeKind.UPDATE_RECORD) _applyUpdate(change);
        else if (change.kind == ChangeKind.TRANSFER_NON_SALE) _applyTransferNonSale(change);
        else if (change.kind == ChangeKind.WALLET_RECOVERY) _applyWalletRecovery(change);
        else _applyRetire(change.tokenId);
    }

    function reject(uint256 proposalId, bytes32 reasonHash) external onlyRole(APPROVER_ROLE) {
        if (reasonHash == bytes32(0)) revert InvalidInput();
        Proposal storage proposal = _pendingForDecision(proposalId);
        proposal.status = ProposalStatus.REJECTED;
        emit ChangeRejected(proposalId, msg.sender, reasonHash);
    }

    function _pendingForDecision(uint256 proposalId) private view returns (Proposal storage proposal) {
        proposal = _proposals[proposalId];
        if (proposal.status == ProposalStatus.NONE) revert InvalidInput();
        if (proposal.status != ProposalStatus.PENDING) revert AlreadyProcessed();
        if (proposal.proposer == msg.sender) revert SamePerson();
    }

    function _applyMint(Change storage change) private {
        if (_tokenOfLand[change.landKey] != 0) revert LandAlreadyRegistered();
        if (!identityRegistry.isVerified(change.to)) revert NotVerified(change.to);
        uint256 tokenId = _nextTokenId++;
        _tokenOfLand[change.landKey] = tokenId;
        Parcel storage parcel = _parcels[tokenId];
        parcel.landKey = change.landKey;
        _mint(change.to, tokenId);
        emit RecordMinted(tokenId, change.landKey, change.to);
        _writeRecord(tokenId, change.certHash, change.recordHash, change.termEnd, change.coHolders);
    }

    function _applyUpdate(Change storage change) private {
        _writeRecord(change.tokenId, change.certHash, change.recordHash, change.termEnd, change.coHolders);
    }

    /// @dev Inheritance, gift or court ruling. Blocked by any blocking flag and by a mortgage.
    function _applyTransferNonSale(Change storage change) private {
        _requireTradable(change.tokenId, false);
        if (!identityRegistry.canReceive(change.to)) revert NotVerified(change.to);
        _transfer(_ownerOf(change.tokenId), change.to, change.tokenId);
        _writeRecord(change.tokenId, change.certHash, change.recordHash, change.termEnd, change.coHolders);
    }

    /// @dev Same person, new wallet: the target must be the current wallet of the holder's identity.
    function _applyWalletRecovery(Change storage change) private {
        address holder = _ownerOf(change.tokenId);
        if (identityRegistry.identityOf(change.to) != identityRegistry.identityOf(holder)) revert InvalidInput();
        if (!identityRegistry.isVerified(change.to)) revert NotVerified(change.to);
        _transfer(holder, change.to, change.tokenId);
        Parcel storage parcel = _parcels[change.tokenId];
        parcel.version += 1;
        emit RecordUpdated(change.tokenId, parcel.version, parcel.certHash, parcel.recordHash);
    }

    function _applyRetire(uint256 tokenId) private {
        Parcel storage parcel = _parcels[tokenId];
        parcel.retired = true;
        delete _tokenOfLand[parcel.landKey];
        _burn(tokenId);
        emit RecordRetired(tokenId, parcel.landKey);
    }

    function _writeRecord(
        uint256 tokenId,
        bytes32 certHash,
        bytes32 recordHash,
        uint64 termEnd,
        bytes32[] memory coHolders
    ) private {
        Parcel storage parcel = _parcels[tokenId];
        parcel.certHash = certHash;
        parcel.recordHash = recordHash;
        parcel.termEnd = termEnd;
        parcel.version += 1;
        _coHolders[tokenId] = coHolders;
        emit RecordUpdated(tokenId, parcel.version, certHash, recordHash);
    }

    function _validateCoHolders(bytes32[] memory coHolders) private pure {
        uint256 count = coHolders.length;
        if (count > MAX_CO_HOLDERS) revert InvalidInput();
        for (uint256 i; i < count; ++i) {
            if (coHolders[i] == bytes32(0)) revert InvalidInput();
            for (uint256 j; j < i; ++j) {
                if (coHolders[i] == coHolders[j]) revert InvalidInput();
            }
        }
    }

    // ---------------------------------------------------------------- restrictions

    function setRestriction(uint256 tokenId, uint32 flag, bool imposed, bytes32 basis)
        external
        onlyRole(RESTRICTION_ROLE)
    {
        if (basis == bytes32(0) || !_isSettableFlag(flag)) revert InvalidInput();
        Parcel storage parcel = _live(tokenId);
        bool present = parcel.restrictions & flag != 0;
        if (present == imposed) revert InvalidInput();
        parcel.restrictions = imposed ? parcel.restrictions | flag : parcel.restrictions & ~flag;
        emit RestrictionChanged(tokenId, flag, imposed, basis, msg.sender);
    }

    function registerMortgage(uint256 tokenId, address lender, bytes32 basis) external onlyRole(RESTRICTION_ROLE) {
        if (lender == address(0) || basis == bytes32(0)) revert InvalidInput();
        Parcel storage parcel = _live(tokenId);
        if (parcel.mortgagee != address(0)) revert InvalidInput();
        if (parcel.activeDeal != 0) revert InDeal(tokenId, parcel.activeDeal);
        parcel.mortgagee = lender;
        parcel.restrictions |= MORTGAGE;
        emit MortgageRegistered(tokenId, lender, basis);
        emit RestrictionChanged(tokenId, MORTGAGE, true, basis, msg.sender);
    }

    function releaseMortgage(uint256 tokenId, bytes32 basis) external onlyRole(RESTRICTION_ROLE) {
        if (basis == bytes32(0)) revert InvalidInput();
        Parcel storage parcel = _live(tokenId);
        if (parcel.mortgagee == address(0)) revert InvalidInput();
        _clearMortgage(tokenId, parcel, basis);
    }

    function _clearMortgage(uint256 tokenId, Parcel storage parcel, bytes32 basis) private {
        parcel.mortgagee = address(0);
        parcel.restrictions &= ~MORTGAGE;
        emit RestrictionChanged(tokenId, MORTGAGE, false, basis, msg.sender);
    }

    function _isSettableFlag(uint32 flag) private pure returns (bool) {
        return flag == DISPUTE || flag == SEIZURE || flag == INJUNCTION || flag == RECOVERY_DECISION
            || flag == INFO_PLANNING || flag == INFO_RECOVERY_NOTICE;
    }

    // ---------------------------------------------------------------- escrow hooks

    function lockForDeal(uint256 tokenId, uint256 dealId) external onlyRole(ESCROW_ROLE) {
        if (dealId == 0) revert InvalidInput();
        Parcel storage parcel = _live(tokenId);
        if (parcel.activeDeal != 0) revert InDeal(tokenId, parcel.activeDeal);
        parcel.activeDeal = dealId;
        emit DealLockChanged(tokenId, dealId);
    }

    function unlockDeal(uint256 tokenId) external onlyRole(ESCROW_ROLE) {
        _parcels[tokenId].activeDeal = 0;
        emit DealLockChanged(tokenId, 0);
    }

    /// @dev Called inside LandEscrow.approveAndSettle. Clears a released mortgage first, then
    /// re-checks every blocking flag and the land-use term before the holder changes.
    function settleSale(
        uint256 tokenId,
        address buyer,
        bytes32 newCertHash,
        bytes32 newRecordHash,
        bytes32[] calldata newCoHolders,
        bool mortgageReleased,
        bytes32 registryRef
    ) external onlyRole(ESCROW_ROLE) {
        if (newCertHash == bytes32(0) || newRecordHash == bytes32(0) || registryRef == bytes32(0)) {
            revert InvalidInput();
        }
        _validateCoHolders(newCoHolders);
        Parcel storage parcel = _live(tokenId);
        if (mortgageReleased && parcel.mortgagee != address(0)) _clearMortgage(tokenId, parcel, registryRef);
        _requireTradable(tokenId, false);
        if (!identityRegistry.canReceive(buyer)) revert NotVerified(buyer);
        parcel.activeDeal = 0;
        _transfer(_ownerOf(tokenId), buyer, tokenId);
        _writeRecord(tokenId, newCertHash, newRecordHash, parcel.termEnd, newCoHolders);
        emit DealLockChanged(tokenId, 0);
    }

    // ---------------------------------------------------------------- reads

    function parcelOf(uint256 tokenId) external view returns (Parcel memory) {
        return _parcels[tokenId];
    }

    function coHoldersOf(uint256 tokenId) external view returns (bytes32[] memory) {
        return _coHolders[tokenId];
    }

    function proposalOf(uint256 proposalId) external view returns (Proposal memory) {
        return _proposals[proposalId];
    }

    function tokenOfLand(bytes32 landKey) external view returns (uint256) {
        return _tokenOfLand[landKey];
    }

    function requireTradable(uint256 tokenId, bool allowMortgage) external view {
        _requireTradable(tokenId, allowMortgage);
    }

    function _requireTradable(uint256 tokenId, bool allowMortgage) private view {
        Parcel storage parcel = _live(tokenId);
        uint32 blocking = allowMortgage ? BLOCKING_FLAGS : BLOCKING_FLAGS | MORTGAGE;
        if (parcel.restrictions & blocking != 0) revert Blocked(tokenId, parcel.restrictions);
        if (parcel.termEnd != 0 && parcel.termEnd < block.timestamp) revert TermExpired();
    }

    function _live(uint256 tokenId) private view returns (Parcel storage parcel) {
        _requireOwned(tokenId);
        parcel = _parcels[tokenId];
    }

    // ---------------------------------------------------------------- transfer lock

    /// @dev Standard transfers pass the caller as `auth`; internal mint, burn and _transfer pass zero.
    function _update(address to, uint256 tokenId, address auth) internal override returns (address) {
        if (auth != address(0)) revert NotFreelyTransferable();
        return super._update(to, tokenId, auth);
    }

    function approve(address, uint256) public pure override {
        revert NotFreelyTransferable();
    }

    function setApprovalForAll(address, bool) public pure override {
        revert NotFreelyTransferable();
    }

    function supportsInterface(bytes4 interfaceId) public view override(ERC721, AccessControl) returns (bool) {
        return super.supportsInterface(interfaceId);
    }
}
