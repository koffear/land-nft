// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC721Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {LandFixture} from "./LandFixture.sol";
import {IdentityRegistry} from "../src/IdentityRegistry.sol";
import {LandRegistry} from "../src/LandRegistry.sol";

contract LandRegistryRecordsTest is LandFixture {
    function test_MintNeedsTwoDifferentPeople() public {
        vm.prank(officer);
        uint256 proposalId = registry.propose(_mintChange("DEMO-0001", seller, _noCoHolders(), 0));

        vm.startPrank(admin);
        registry.grantRole(registry.APPROVER_ROLE(), officer);
        vm.stopPrank();
        vm.startPrank(officer);
        vm.expectRevert(LandRegistry.SamePerson.selector);
        registry.approveChange(proposalId);
        vm.expectRevert(LandRegistry.SamePerson.selector);
        registry.reject(proposalId, REASON);
        vm.stopPrank();

        vm.expectEmit(address(registry));
        emit LandRegistry.ChangeApproved(proposalId, LandRegistry.ChangeKind.MINT, 0, approver, BASIS);
        vm.expectEmit(address(registry));
        emit LandRegistry.RecordMinted(1, keccak256("DEMO-0001"), seller);
        vm.prank(approver);
        registry.approveChange(proposalId);

        assertEq(registry.ownerOf(1), seller);
        LandRegistry.Parcel memory parcel = registry.parcelOf(1);
        assertEq(parcel.version, 1);
        assertEq(parcel.landKey, keccak256("DEMO-0001"));
        assertEq(uint8(registry.proposalOf(proposalId).status), uint8(LandRegistry.ProposalStatus.APPROVED));
    }

    function test_ProposeRecordsVersionAndProposer() public {
        uint256 tokenId = _mintPlain("DEMO-0001");
        vm.expectEmit(address(registry));
        emit LandRegistry.ChangeProposed(2, LandRegistry.ChangeKind.UPDATE_RECORD, tokenId, officer, BASIS);
        vm.prank(officer);
        uint256 proposalId = registry.propose(_change(LandRegistry.ChangeKind.UPDATE_RECORD, tokenId, address(0)));
        LandRegistry.Proposal memory proposal = registry.proposalOf(proposalId);
        assertEq(proposal.proposer, officer);
        assertEq(proposal.version, 1);
        assertEq(uint8(proposal.status), uint8(LandRegistry.ProposalStatus.PENDING));
    }

    function test_OneActiveRecordPerLandCode() public {
        _mintPlain("DEMO-0001");
        vm.prank(officer);
        uint256 duplicate = registry.propose(_mintChange("DEMO-0001", buyer, _noCoHolders(), 0));
        vm.prank(approver);
        vm.expectRevert(LandRegistry.LandAlreadyRegistered.selector);
        registry.approveChange(duplicate);
    }

    function test_MintRequiresVerifiedHolder() public {
        vm.prank(officer);
        uint256 proposalId = registry.propose(_mintChange("DEMO-0001", outsider, _noCoHolders(), 0));
        vm.prank(approver);
        vm.expectRevert(abi.encodeWithSelector(LandRegistry.NotVerified.selector, outsider));
        registry.approveChange(proposalId);
    }

    function test_DecisionsAreFinal() public {
        vm.prank(officer);
        uint256 proposalId = registry.propose(_mintChange("DEMO-0001", seller, _noCoHolders(), 0));
        vm.expectEmit(address(registry));
        emit LandRegistry.ChangeRejected(proposalId, approver, REASON);
        vm.startPrank(approver);
        registry.reject(proposalId, REASON);
        vm.expectRevert(LandRegistry.AlreadyProcessed.selector);
        registry.approveChange(proposalId);
        vm.expectRevert(LandRegistry.AlreadyProcessed.selector);
        registry.reject(proposalId, REASON);
        vm.expectRevert(LandRegistry.InvalidInput.selector);
        registry.approveChange(999);
        vm.stopPrank();
        assertEq(uint8(registry.proposalOf(proposalId).status), uint8(LandRegistry.ProposalStatus.REJECTED));
    }

    function test_RejectNeedsReason() public {
        vm.prank(officer);
        uint256 proposalId = registry.propose(_mintChange("DEMO-0001", seller, _noCoHolders(), 0));
        vm.prank(approver);
        vm.expectRevert(LandRegistry.InvalidInput.selector);
        registry.reject(proposalId, bytes32(0));
    }

    function test_StaleProposalCannotBeApproved() public {
        uint256 tokenId = _mintPlain("DEMO-0001");
        vm.startPrank(officer);
        uint256 first = registry.propose(_change(LandRegistry.ChangeKind.UPDATE_RECORD, tokenId, address(0)));
        uint256 second = registry.propose(_change(LandRegistry.ChangeKind.UPDATE_RECORD, tokenId, address(0)));
        vm.stopPrank();
        vm.startPrank(approver);
        registry.approveChange(first);
        vm.expectRevert(LandRegistry.StaleProposal.selector);
        registry.approveChange(second);
        vm.stopPrank();
    }

    function test_UpdateRecordChangesHashesTermAndCoHolders() public {
        uint256 tokenId = _mintPlain("DEMO-0001");
        LandRegistry.Change memory change = _change(LandRegistry.ChangeKind.UPDATE_RECORD, tokenId, address(0));
        change.termEnd = uint64(block.timestamp + 50 * 365 days);
        change.coHolders = _oneCoHolder();
        vm.prank(officer);
        uint256 proposalId = registry.propose(change);
        vm.expectEmit(address(registry));
        emit LandRegistry.RecordUpdated(tokenId, 2, change.certHash, change.recordHash);
        vm.prank(approver);
        registry.approveChange(proposalId);

        LandRegistry.Parcel memory parcel = registry.parcelOf(tokenId);
        assertEq(parcel.version, 2);
        assertEq(parcel.termEnd, change.termEnd);
        assertEq(registry.coHoldersOf(tokenId)[0], CO_HOLDER_ID);
    }

    function test_ChangesWaitWhileParcelIsInDeal() public {
        uint256 tokenId = _mintPlain("DEMO-0001");
        uint256 dealId = _createDeal(tokenId);
        _deposit(dealId);
        vm.prank(officer);
        uint256 proposalId = registry.propose(_change(LandRegistry.ChangeKind.UPDATE_RECORD, tokenId, address(0)));
        vm.prank(approver);
        vm.expectRevert(abi.encodeWithSelector(LandRegistry.InDeal.selector, tokenId, dealId));
        registry.approveChange(proposalId);
    }

    function test_ProposeValidatesInput() public {
        uint256 tokenId = _mintPlain("DEMO-0001");
        vm.startPrank(officer);

        LandRegistry.Change memory noBasis = _mintChange("DEMO-0002", seller, _noCoHolders(), 0);
        noBasis.legalBasisHash = bytes32(0);
        _expectProposeFails(noBasis);

        bytes32[] memory tooMany = new bytes32[](21);
        for (uint256 i; i < tooMany.length; ++i) tooMany[i] = bytes32(i + 1);
        _expectProposeFails(_mintChange("DEMO-0002", seller, tooMany, 0));

        bytes32[] memory withZero = new bytes32[](1);
        _expectProposeFails(_mintChange("DEMO-0002", seller, withZero, 0));

        bytes32[] memory duplicated = new bytes32[](2);
        duplicated[0] = CO_HOLDER_ID;
        duplicated[1] = CO_HOLDER_ID;
        _expectProposeFails(_mintChange("DEMO-0002", seller, duplicated, 0));

        LandRegistry.Change memory mint = _mintChange("DEMO-0002", seller, _noCoHolders(), 0);
        mint.tokenId = tokenId;
        _expectProposeFails(mint);
        mint = _mintChange("DEMO-0002", address(0), _noCoHolders(), 0);
        _expectProposeFails(mint);
        mint = _mintChange("DEMO-0002", seller, _noCoHolders(), 0);
        mint.landKey = bytes32(0);
        _expectProposeFails(mint);
        mint = _mintChange("DEMO-0002", seller, _noCoHolders(), 0);
        mint.certHash = bytes32(0);
        _expectProposeFails(mint);
        mint = _mintChange("DEMO-0002", seller, _noCoHolders(), 0);
        mint.recordHash = bytes32(0);
        _expectProposeFails(mint);

        LandRegistry.Change memory update = _change(LandRegistry.ChangeKind.UPDATE_RECORD, tokenId, address(0));
        update.certHash = bytes32(0);
        _expectProposeFails(update);
        update = _change(LandRegistry.ChangeKind.TRANSFER_NON_SALE, tokenId, heir);
        update.recordHash = bytes32(0);
        _expectProposeFails(update);
        _expectProposeFails(_change(LandRegistry.ChangeKind.TRANSFER_NON_SALE, tokenId, address(0)));
        _expectProposeFails(_change(LandRegistry.ChangeKind.WALLET_RECOVERY, tokenId, address(0)));
        vm.stopPrank();
    }

    function test_ProposeOnUnknownTokenFails() public {
        vm.prank(officer);
        vm.expectRevert(abi.encodeWithSelector(IERC721Errors.ERC721NonexistentToken.selector, 42));
        registry.propose(_change(LandRegistry.ChangeKind.RETIRE, 42, address(0)));
    }

    function _expectProposeFails(LandRegistry.Change memory change) private {
        vm.expectRevert(LandRegistry.InvalidInput.selector);
        registry.propose(change);
    }
}

contract LandRegistryTransfersTest is LandFixture {
    uint256 internal tokenId;

    function setUp() public override {
        super.setUp();
        tokenId = _mintParcel("DEMO-0001", seller, _oneCoHolder(), 0);
    }

    function test_StandardTransfersAreBlocked() public {
        vm.startPrank(seller);
        vm.expectRevert(LandRegistry.NotFreelyTransferable.selector);
        registry.transferFrom(seller, buyer, tokenId);
        vm.expectRevert(LandRegistry.NotFreelyTransferable.selector);
        registry.safeTransferFrom(seller, buyer, tokenId);
        vm.expectRevert(LandRegistry.NotFreelyTransferable.selector);
        registry.safeTransferFrom(seller, buyer, tokenId, "");
        vm.expectRevert(LandRegistry.NotFreelyTransferable.selector);
        registry.approve(buyer, tokenId);
        vm.expectRevert(LandRegistry.NotFreelyTransferable.selector);
        registry.setApprovalForAll(buyer, true);
        vm.stopPrank();
        assertEq(registry.ownerOf(tokenId), seller);
    }

    function test_InheritanceMovesRecordToHeir() public {
        _proposeAndApprove(_change(LandRegistry.ChangeKind.TRANSFER_NON_SALE, tokenId, heir));
        assertEq(registry.ownerOf(tokenId), heir);
        assertEq(registry.parcelOf(tokenId).version, 2);
        assertEq(registry.coHoldersOf(tokenId).length, 0);
    }

    function test_InheritanceBlockedByDispute() public {
        vm.prank(enforcer);
        registry.setRestriction(tokenId, FLAG_DISPUTE, true, BASIS);
        vm.prank(officer);
        uint256 proposalId = registry.propose(_change(LandRegistry.ChangeKind.TRANSFER_NON_SALE, tokenId, heir));
        vm.prank(approver);
        vm.expectRevert(abi.encodeWithSelector(LandRegistry.Blocked.selector, tokenId, FLAG_DISPUTE));
        registry.approveChange(proposalId);
    }

    function test_InheritanceBlockedByMortgage() public {
        vm.prank(enforcer);
        registry.registerMortgage(tokenId, lender, BASIS);
        vm.prank(officer);
        uint256 proposalId = registry.propose(_change(LandRegistry.ChangeKind.TRANSFER_NON_SALE, tokenId, heir));
        vm.prank(approver);
        vm.expectRevert(abi.encodeWithSelector(LandRegistry.Blocked.selector, tokenId, FLAG_MORTGAGE));
        registry.approveChange(proposalId);
    }

    function test_InheritanceRequiresEligibleRecipient() public {
        bytes32 foreignId = keccak256("id-foreign");
        address foreigner = makeAddr("foreigner");
        _registerIdentity(foreignId, foreigner, false);
        vm.prank(officer);
        uint256 proposalId =
            registry.propose(_change(LandRegistry.ChangeKind.TRANSFER_NON_SALE, tokenId, foreigner));
        vm.prank(approver);
        vm.expectRevert(abi.encodeWithSelector(LandRegistry.NotVerified.selector, foreigner));
        registry.approveChange(proposalId);
    }

    function test_WalletRecoveryMovesRecordToSamePersonsNewWallet() public {
        address newWallet = makeAddr("seller-new-phone");
        vm.prank(officer);
        identity.replaceWallet(SELLER_ID, newWallet, REASON);
        _proposeAndApprove(_change(LandRegistry.ChangeKind.WALLET_RECOVERY, tokenId, newWallet));
        assertEq(registry.ownerOf(tokenId), newWallet);
        assertEq(registry.parcelOf(tokenId).version, 2);
        assertEq(registry.coHoldersOf(tokenId)[0], CO_HOLDER_ID, "co-holders unchanged");
    }

    function test_WalletRecoveryRejectsAnotherPerson() public {
        vm.prank(officer);
        uint256 proposalId = registry.propose(_change(LandRegistry.ChangeKind.WALLET_RECOVERY, tokenId, buyer));
        vm.prank(approver);
        vm.expectRevert(LandRegistry.InvalidInput.selector);
        registry.approveChange(proposalId);
    }

    function test_WalletRecoveryRequiresVerifiedWallet() public {
        address newWallet = makeAddr("seller-new-phone");
        vm.startPrank(officer);
        identity.replaceWallet(SELLER_ID, newWallet, REASON);
        identity.setActive(SELLER_ID, false, REASON);
        uint256 proposalId = registry.propose(_change(LandRegistry.ChangeKind.WALLET_RECOVERY, tokenId, newWallet));
        vm.stopPrank();
        vm.prank(approver);
        vm.expectRevert(abi.encodeWithSelector(LandRegistry.NotVerified.selector, newWallet));
        registry.approveChange(proposalId);
    }

    function test_SplitRetiresParentAndFreesLandCodeForReissue() public {
        bytes32 landKey = keccak256("DEMO-0001");
        vm.prank(officer);
        uint256 proposalId = registry.propose(_change(LandRegistry.ChangeKind.RETIRE, tokenId, address(0)));
        vm.expectEmit(address(registry));
        emit LandRegistry.RecordRetired(tokenId, landKey);
        vm.prank(approver);
        registry.approveChange(proposalId);

        assertTrue(registry.parcelOf(tokenId).retired);
        assertEq(registry.tokenOfLand(landKey), 0);
        vm.expectRevert(abi.encodeWithSelector(IERC721Errors.ERC721NonexistentToken.selector, tokenId));
        registry.ownerOf(tokenId);

        uint256 childA = _mintParcel("DEMO-0001-A", seller, _noCoHolders(), 0);
        uint256 childB = _mintParcel("DEMO-0001-B", seller, _noCoHolders(), 0);
        uint256 reissued = _mintParcel("DEMO-0001", seller, _noCoHolders(), 0);
        assertTrue(childA != tokenId && childB != childA && reissued > childB);
    }

    function test_SupportsBothInterfaces() public view {
        assertTrue(registry.supportsInterface(type(IERC721).interfaceId));
        assertTrue(registry.supportsInterface(type(IAccessControl).interfaceId));
    }

    function test_ConstructorRejectsZeroAddresses() public {
        vm.expectRevert(LandRegistry.InvalidInput.selector);
        new LandRegistry(address(0), identity);
        vm.expectRevert(LandRegistry.InvalidInput.selector);
        new LandRegistry(admin, IdentityRegistry(address(0)));
    }
}

contract LandRegistryRestrictionsTest is LandFixture {
    uint256 internal tokenId;

    function setUp() public override {
        super.setUp();
        tokenId = _mintPlain("DEMO-0001");
    }

    function test_EachBlockingFlagBlocksTrading() public {
        uint32[4] memory flags = [FLAG_DISPUTE, FLAG_SEIZURE, FLAG_INJUNCTION, FLAG_RECOVERY_DECISION];
        for (uint256 i; i < flags.length; ++i) {
            vm.prank(enforcer);
            registry.setRestriction(tokenId, flags[i], true, BASIS);
            vm.expectRevert(abi.encodeWithSelector(LandRegistry.Blocked.selector, tokenId, flags[i]));
            registry.requireTradable(tokenId, true);
            vm.prank(enforcer);
            registry.setRestriction(tokenId, flags[i], false, BASIS);
            registry.requireTradable(tokenId, true);
        }
    }

    function test_InformationFlagsOnlyWarn() public {
        vm.startPrank(enforcer);
        registry.setRestriction(tokenId, FLAG_INFO_PLANNING, true, BASIS);
        registry.setRestriction(tokenId, FLAG_INFO_RECOVERY_NOTICE, true, BASIS);
        vm.stopPrank();
        registry.requireTradable(tokenId, false);
        assertEq(registry.parcelOf(tokenId).restrictions, FLAG_INFO_PLANNING | FLAG_INFO_RECOVERY_NOTICE);
    }

    function test_TwoAuthoritiesHoldIndependentFlags() public {
        vm.startPrank(enforcer);
        registry.setRestriction(tokenId, FLAG_SEIZURE, true, BASIS);
        registry.setRestriction(tokenId, FLAG_INJUNCTION, true, BASIS);
        registry.setRestriction(tokenId, FLAG_SEIZURE, false, BASIS);
        vm.stopPrank();
        vm.expectRevert(abi.encodeWithSelector(LandRegistry.Blocked.selector, tokenId, FLAG_INJUNCTION));
        registry.requireTradable(tokenId, true);
    }

    function test_SetRestrictionEmitsWithActor() public {
        vm.expectEmit(address(registry));
        emit LandRegistry.RestrictionChanged(tokenId, FLAG_SEIZURE, true, BASIS, enforcer);
        vm.prank(enforcer);
        registry.setRestriction(tokenId, FLAG_SEIZURE, true, BASIS);
    }

    function test_SetRestrictionValidatesInput() public {
        uint32 twoFlags = FLAG_SEIZURE | FLAG_DISPUTE;
        vm.startPrank(enforcer);
        vm.expectRevert(LandRegistry.InvalidInput.selector);
        registry.setRestriction(tokenId, FLAG_SEIZURE, true, bytes32(0));
        vm.expectRevert(LandRegistry.InvalidInput.selector);
        registry.setRestriction(tokenId, FLAG_MORTGAGE, true, BASIS);
        vm.expectRevert(LandRegistry.InvalidInput.selector);
        registry.setRestriction(tokenId, twoFlags, true, BASIS);
        vm.expectRevert(LandRegistry.InvalidInput.selector);
        registry.setRestriction(tokenId, FLAG_SEIZURE, false, BASIS);
        registry.setRestriction(tokenId, FLAG_SEIZURE, true, BASIS);
        vm.expectRevert(LandRegistry.InvalidInput.selector);
        registry.setRestriction(tokenId, FLAG_SEIZURE, true, BASIS);
        vm.stopPrank();
    }

    function test_ExpiredTermBlocksTrading() public {
        uint256 leased = _mintParcel("DEMO-0002", seller, _noCoHolders(), uint64(block.timestamp + 10 days));
        registry.requireTradable(leased, true);
        vm.warp(block.timestamp + 11 days);
        vm.expectRevert(LandRegistry.TermExpired.selector);
        registry.requireTradable(leased, true);
    }

    function test_MortgageRegistrationAndRelease() public {
        vm.expectEmit(address(registry));
        emit LandRegistry.MortgageRegistered(tokenId, lender, BASIS);
        vm.prank(enforcer);
        registry.registerMortgage(tokenId, lender, BASIS);
        assertEq(registry.parcelOf(tokenId).mortgagee, lender);
        registry.requireTradable(tokenId, true);
        vm.expectRevert(abi.encodeWithSelector(LandRegistry.Blocked.selector, tokenId, FLAG_MORTGAGE));
        registry.requireTradable(tokenId, false);

        vm.prank(enforcer);
        registry.releaseMortgage(tokenId, BASIS);
        assertEq(registry.parcelOf(tokenId).mortgagee, address(0));
        registry.requireTradable(tokenId, false);
    }

    function test_MortgageValidation() public {
        vm.startPrank(enforcer);
        vm.expectRevert(LandRegistry.InvalidInput.selector);
        registry.registerMortgage(tokenId, address(0), BASIS);
        vm.expectRevert(LandRegistry.InvalidInput.selector);
        registry.registerMortgage(tokenId, lender, bytes32(0));
        vm.expectRevert(LandRegistry.InvalidInput.selector);
        registry.releaseMortgage(tokenId, BASIS);
        registry.registerMortgage(tokenId, lender, BASIS);
        vm.expectRevert(LandRegistry.InvalidInput.selector);
        registry.registerMortgage(tokenId, makeAddr("second-lender"), BASIS);
        vm.expectRevert(LandRegistry.InvalidInput.selector);
        registry.releaseMortgage(tokenId, bytes32(0));
        vm.stopPrank();
    }

    function test_NoMortgageWhileInDeal() public {
        uint256 dealId = _createDeal(tokenId);
        _deposit(dealId);
        vm.prank(enforcer);
        vm.expectRevert(abi.encodeWithSelector(LandRegistry.InDeal.selector, tokenId, dealId));
        registry.registerMortgage(tokenId, lender, BASIS);
    }
}

contract LandRegistryEscrowHooksTest is LandFixture {
    uint256 internal tokenId;

    function setUp() public override {
        super.setUp();
        tokenId = _mintPlain("DEMO-0001");
    }

    function test_LockIsExclusive() public {
        vm.startPrank(address(escrow));
        vm.expectRevert(LandRegistry.InvalidInput.selector);
        registry.lockForDeal(tokenId, 0);
        vm.expectEmit(address(registry));
        emit LandRegistry.DealLockChanged(tokenId, 7);
        registry.lockForDeal(tokenId, 7);
        vm.expectRevert(abi.encodeWithSelector(LandRegistry.InDeal.selector, tokenId, 7));
        registry.lockForDeal(tokenId, 8);
        registry.unlockDeal(tokenId);
        registry.lockForDeal(tokenId, 8);
        vm.stopPrank();
        assertEq(registry.parcelOf(tokenId).activeDeal, 8);
    }

    function test_SettleSaleValidatesInput() public {
        bytes32[] memory none = _noCoHolders();
        vm.startPrank(address(escrow));
        vm.expectRevert(LandRegistry.InvalidInput.selector);
        registry.settleSale(tokenId, buyer, bytes32(0), NEW_RECORD, none, false, REGISTRY_REF);
        vm.expectRevert(LandRegistry.InvalidInput.selector);
        registry.settleSale(tokenId, buyer, NEW_CERT, bytes32(0), none, false, REGISTRY_REF);
        vm.expectRevert(LandRegistry.InvalidInput.selector);
        registry.settleSale(tokenId, buyer, NEW_CERT, NEW_RECORD, none, false, bytes32(0));
        vm.expectRevert(abi.encodeWithSelector(LandRegistry.NotVerified.selector, outsider));
        registry.settleSale(tokenId, outsider, NEW_CERT, NEW_RECORD, none, false, REGISTRY_REF);
        vm.stopPrank();
    }

    function test_SettleSaleKeepsMortgageUnlessReleased() public {
        vm.prank(enforcer);
        registry.registerMortgage(tokenId, lender, BASIS);
        bytes32[] memory none = _noCoHolders();
        vm.startPrank(address(escrow));
        vm.expectRevert(abi.encodeWithSelector(LandRegistry.Blocked.selector, tokenId, FLAG_MORTGAGE));
        registry.settleSale(tokenId, buyer, NEW_CERT, NEW_RECORD, none, false, REGISTRY_REF);
        registry.settleSale(tokenId, buyer, NEW_CERT, NEW_RECORD, none, true, REGISTRY_REF);
        vm.stopPrank();
        assertEq(registry.ownerOf(tokenId), buyer);
        assertEq(registry.parcelOf(tokenId).mortgagee, address(0));
    }
}
