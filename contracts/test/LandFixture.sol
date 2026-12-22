// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IdentityRegistry} from "../src/IdentityRegistry.sol";
import {LandRegistry} from "../src/LandRegistry.sol";
import {VNDSettlementToken} from "../src/VNDSettlementToken.sol";
import {LandEscrow} from "../src/LandEscrow.sol";

/// @dev Shared deployment, roles and helpers. Amounts follow the worked example in the
/// design document: price 3 billion, deposit 300 million, PIT 60 million, registration fee 15 million.
abstract contract LandFixture is Test {
    uint256 internal constant PRICE = 3_000_000_000;
    uint256 internal constant DEPOSIT = 300_000_000;
    uint256 internal constant SELLER_TAX = 60_000_000;
    uint256 internal constant BUYER_FEE = 15_000_000;
    uint256 internal constant PAYOFF = 1_000_000_000;
    uint256 internal constant START = 1_800_000_000;
    uint64 internal constant FUND_WINDOW = 7 days;
    uint64 internal constant NOTARIZE_WINDOW = 30 days;
    uint64 internal constant IDENTITY_VALIDITY = 365 days;

    bytes32 internal constant TERMS = keccak256("terms-v1");
    bytes32 internal constant CONTRACT_DOC = keccak256("notarized-contract");
    bytes32 internal constant TAX_NOTICE = keccak256("tax-notice");
    bytes32 internal constant NEW_CERT = keccak256("new-cert");
    bytes32 internal constant NEW_RECORD = keccak256("new-record");
    bytes32 internal constant REGISTRY_REF = keccak256("cadastral-entry");
    bytes32 internal constant BASIS = keccak256("legal-basis");
    bytes32 internal constant REASON = keccak256("reason");

    bytes32 internal constant SELLER_ID = keccak256("id-seller");
    bytes32 internal constant CO_HOLDER_ID = keccak256("id-co-holder");
    bytes32 internal constant BUYER_ID = keccak256("id-buyer");
    bytes32 internal constant HEIR_ID = keccak256("id-heir");

    address internal admin = makeAddr("admin");
    address internal officer = makeAddr("officer");
    address internal approver = makeAddr("approver");
    address internal notary = makeAddr("notary");
    address internal taxOfficer = makeAddr("taxOfficer");
    address internal bank = makeAddr("bank");
    address internal lender = makeAddr("lender");
    address internal enforcer = makeAddr("enforcer");
    address internal arbiter = makeAddr("arbiter");
    address internal seller = makeAddr("seller");
    address internal coHolder = makeAddr("coHolder");
    address internal buyer = makeAddr("buyer");
    address internal heir = makeAddr("heir");
    address internal treasury = makeAddr("treasury");
    address internal outsider = makeAddr("outsider");

    IdentityRegistry internal identity;
    LandRegistry internal registry;
    VNDSettlementToken internal vnd;
    LandEscrow internal escrow;

    // Read once so tests never make a view call between vm.prank and the call under test.
    uint32 internal FLAG_DISPUTE;
    uint32 internal FLAG_SEIZURE;
    uint32 internal FLAG_INJUNCTION;
    uint32 internal FLAG_RECOVERY_DECISION;
    uint32 internal FLAG_MORTGAGE;
    uint32 internal FLAG_INFO_PLANNING;
    uint32 internal FLAG_INFO_RECOVERY_NOTICE;

    uint256 private _bankRefNonce;

    function setUp() public virtual {
        vm.warp(START);
        identity = new IdentityRegistry(admin);
        registry = new LandRegistry(admin, identity);
        vnd = new VNDSettlementToken(admin);
        escrow = new LandEscrow(admin, registry, vnd, treasury);

        FLAG_DISPUTE = registry.DISPUTE();
        FLAG_SEIZURE = registry.SEIZURE();
        FLAG_INJUNCTION = registry.INJUNCTION();
        FLAG_RECOVERY_DECISION = registry.RECOVERY_DECISION();
        FLAG_MORTGAGE = registry.MORTGAGE();
        FLAG_INFO_PLANNING = registry.INFO_PLANNING();
        FLAG_INFO_RECOVERY_NOTICE = registry.INFO_RECOVERY_NOTICE();

        vm.startPrank(admin);
        identity.grantRole(identity.IDENTITY_ROLE(), officer);
        registry.grantRole(registry.OFFICER_ROLE(), officer);
        registry.grantRole(registry.APPROVER_ROLE(), approver);
        registry.grantRole(registry.RESTRICTION_ROLE(), enforcer);
        registry.grantRole(registry.ESCROW_ROLE(), address(escrow));
        vnd.grantRole(vnd.BANK_ROLE(), bank);
        vnd.grantRole(vnd.ESCROW_ROLE(), address(escrow));
        escrow.grantRole(escrow.NOTARY_ROLE(), notary);
        escrow.grantRole(escrow.TAX_ROLE(), taxOfficer);
        escrow.grantRole(escrow.OFFICER_ROLE(), officer);
        escrow.grantRole(escrow.APPROVER_ROLE(), approver);
        escrow.grantRole(escrow.ARBITER_ROLE(), arbiter);
        vm.stopPrank();

        _registerIdentity(SELLER_ID, seller, true);
        _registerIdentity(CO_HOLDER_ID, coHolder, true);
        _registerIdentity(BUYER_ID, buyer, true);
        _registerIdentity(HEIR_ID, heir, true);
    }

    // ------------------------------------------------------------------ identity and records

    function _registerIdentity(bytes32 id, address wallet, bool canReceiveLand) internal {
        vm.prank(officer);
        identity.register(id, wallet, uint64(block.timestamp + IDENTITY_VALIDITY), canReceiveLand);
    }

    function _noCoHolders() internal pure returns (bytes32[] memory) {
        return new bytes32[](0);
    }

    function _oneCoHolder() internal pure returns (bytes32[] memory list) {
        list = new bytes32[](1);
        list[0] = CO_HOLDER_ID;
    }

    function _mintChange(string memory landCode, address holder, bytes32[] memory coHolders, uint64 termEnd)
        internal
        pure
        returns (LandRegistry.Change memory)
    {
        return LandRegistry.Change({
            kind: LandRegistry.ChangeKind.MINT,
            tokenId: 0,
            to: holder,
            landKey: keccak256(bytes(landCode)),
            certHash: keccak256(abi.encode("cert", landCode)),
            recordHash: keccak256(abi.encode("record", landCode)),
            termEnd: termEnd,
            coHolders: coHolders,
            legalBasisHash: BASIS
        });
    }

    function _change(LandRegistry.ChangeKind kind, uint256 tokenId, address to)
        internal
        pure
        returns (LandRegistry.Change memory)
    {
        return LandRegistry.Change({
            kind: kind,
            tokenId: tokenId,
            to: to,
            landKey: bytes32(0),
            certHash: keccak256(abi.encode("cert", kind, tokenId)),
            recordHash: keccak256(abi.encode("record", kind, tokenId)),
            termEnd: 0,
            coHolders: new bytes32[](0),
            legalBasisHash: BASIS
        });
    }

    function _proposeAndApprove(LandRegistry.Change memory change) internal returns (uint256 proposalId) {
        vm.prank(officer);
        proposalId = registry.propose(change);
        vm.prank(approver);
        registry.approveChange(proposalId);
    }

    function _mintParcel(string memory landCode, address holder, bytes32[] memory coHolders, uint64 termEnd)
        internal
        returns (uint256)
    {
        _proposeAndApprove(_mintChange(landCode, holder, coHolders, termEnd));
        return registry.tokenOfLand(keccak256(bytes(landCode)));
    }

    function _mintPlain(string memory landCode) internal returns (uint256) {
        return _mintParcel(landCode, seller, _noCoHolders(), 0);
    }

    // ------------------------------------------------------------------ money

    function _lockFunds(address account, uint256 amount) internal {
        vm.prank(bank);
        vnd.lock(account, amount, _nextBankRef());
        vm.prank(account);
        vnd.approve(address(escrow), type(uint256).max);
    }

    function _nextBankRef() internal returns (bytes32) {
        return keccak256(abi.encode("bank-ref", ++_bankRefNonce));
    }

    // ------------------------------------------------------------------ deals

    function _createDeal(uint256 tokenId) internal returns (uint256 dealId) {
        vm.prank(seller);
        dealId = escrow.createDeal(
            tokenId,
            buyer,
            PRICE,
            DEPOSIT,
            uint64(block.timestamp + FUND_WINDOW),
            uint64(block.timestamp + NOTARIZE_WINDOW),
            TERMS
        );
    }

    function _deposit(uint256 dealId) internal {
        _lockFunds(buyer, PRICE + BUYER_FEE);
        vm.prank(buyer);
        escrow.placeDeposit(dealId, PRICE, TERMS);
    }

    function _fund(uint256 dealId) internal {
        vm.prank(buyer);
        escrow.fundBalance(dealId);
    }

    function _notarize(uint256 dealId) internal {
        vm.prank(notary);
        escrow.attestNotarized(dealId, CONTRACT_DOC);
    }

    function _taxNotice(uint256 dealId) internal {
        vm.prank(taxOfficer);
        escrow.attestTaxNotice(dealId, SELLER_TAX, BUYER_FEE, TAX_NOTICE);
    }

    function _payTaxes(uint256 dealId) internal {
        _lockFunds(seller, SELLER_TAX);
        vm.prank(seller);
        escrow.payObligation(dealId);
        vm.prank(buyer);
        escrow.payObligation(dealId);
    }

    function _submit(uint256 dealId) internal {
        vm.prank(officer);
        escrow.submitRegistration(dealId, NEW_CERT, NEW_RECORD, _noCoHolders());
    }

    function _settle(uint256 dealId) internal {
        vm.prank(approver);
        escrow.approveAndSettle(dealId, REGISTRY_REF);
    }

    /// @dev Drives a deal forward along the main path, from wherever it is, until it reaches `target`.
    function _advanceTo(uint256 dealId, LandEscrow.State target) internal {
        LandEscrow.State[7] memory path = [
            LandEscrow.State.DEPOSITED,
            LandEscrow.State.FUNDED,
            LandEscrow.State.NOTARIZED,
            LandEscrow.State.TAX_NOTICED,
            LandEscrow.State.TAX_PAID,
            LandEscrow.State.REGISTERING,
            LandEscrow.State.SETTLED
        ];
        for (uint256 i; i < path.length; ++i) {
            if (_state(dealId) == target) return;
            LandEscrow.State step = path[i];
            if (uint8(step) <= uint8(_state(dealId))) continue;
            if (step == LandEscrow.State.DEPOSITED) _deposit(dealId);
            else if (step == LandEscrow.State.FUNDED) _fund(dealId);
            else if (step == LandEscrow.State.NOTARIZED) _notarize(dealId);
            else if (step == LandEscrow.State.TAX_NOTICED) _taxNotice(dealId);
            else if (step == LandEscrow.State.TAX_PAID) _payTaxes(dealId);
            else if (step == LandEscrow.State.REGISTERING) _submit(dealId);
            else _settle(dealId);
        }
        assertEq(uint8(_state(dealId)), uint8(target), "did not reach target state");
    }

    function _dealAt(LandEscrow.State target) internal returns (uint256 tokenId, uint256 dealId) {
        tokenId = _mintPlain("DEMO-0001");
        dealId = _createDeal(tokenId);
        _advanceTo(dealId, target);
    }

    function _state(uint256 dealId) internal view returns (LandEscrow.State) {
        return escrow.dealOf(dealId).state;
    }

    function _expectBadState(LandEscrow.State current) internal {
        vm.expectRevert(abi.encodeWithSelector(LandEscrow.BadState.selector, current));
    }
}
