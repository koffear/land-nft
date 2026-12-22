// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {LandFixture} from "./LandFixture.sol";
import {LandEscrow} from "../src/LandEscrow.sol";
import {LandRegistry} from "../src/LandRegistry.sol";

contract LandEscrowCreateGuardsTest is LandFixture {
    uint256 internal tokenId;
    uint64 internal fundBy;
    uint64 internal notarizeBy;

    function setUp() public override {
        super.setUp();
        tokenId = _mintPlain("DEMO-0001");
        fundBy = uint64(block.timestamp + FUND_WINDOW);
        notarizeBy = uint64(block.timestamp + NOTARIZE_WINDOW);
    }

    function test_OnlyHolderCreates() public {
        vm.prank(buyer);
        vm.expectRevert(LandEscrow.NotParty.selector);
        escrow.createDeal(tokenId, seller, PRICE, DEPOSIT, fundBy, notarizeBy, TERMS);
    }

    function test_BothSidesMustBeVerifiedAndBuyerEligible() public {
        bytes32 foreignId = keccak256("id-foreign");
        address foreigner = makeAddr("foreigner");
        _registerIdentity(foreignId, foreigner, false);

        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(LandEscrow.NotVerified.selector, foreigner));
        escrow.createDeal(tokenId, foreigner, PRICE, DEPOSIT, fundBy, notarizeBy, TERMS);
        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(LandEscrow.NotVerified.selector, outsider));
        escrow.createDeal(tokenId, outsider, PRICE, DEPOSIT, fundBy, notarizeBy, TERMS);

        vm.prank(officer);
        identity.setActive(SELLER_ID, false, REASON);
        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(LandEscrow.NotVerified.selector, seller));
        escrow.createDeal(tokenId, buyer, PRICE, DEPOSIT, fundBy, notarizeBy, TERMS);
    }

    function test_RejectsInvalidAmountsDatesAndTerms() public {
        vm.startPrank(seller);
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        escrow.createDeal(tokenId, seller, PRICE, DEPOSIT, fundBy, notarizeBy, TERMS);
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        escrow.createDeal(tokenId, buyer, PRICE, 0, fundBy, notarizeBy, TERMS);
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        escrow.createDeal(tokenId, buyer, PRICE, PRICE + 1, fundBy, notarizeBy, TERMS);
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        escrow.createDeal(tokenId, buyer, PRICE, DEPOSIT, fundBy, notarizeBy, bytes32(0));
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        escrow.createDeal(tokenId, buyer, PRICE, DEPOSIT, uint64(block.timestamp), notarizeBy, TERMS);
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        escrow.createDeal(tokenId, buyer, PRICE, DEPOSIT, fundBy, fundBy, TERMS);
        vm.stopPrank();
    }

    function test_EachBlockingFlagStopsNewOffers() public {
        uint32[4] memory flags = [FLAG_DISPUTE, FLAG_SEIZURE, FLAG_INJUNCTION, FLAG_RECOVERY_DECISION];
        for (uint256 i; i < flags.length; ++i) {
            vm.prank(enforcer);
            registry.setRestriction(tokenId, flags[i], true, BASIS);
            vm.prank(seller);
            vm.expectRevert(abi.encodeWithSelector(LandRegistry.Blocked.selector, tokenId, flags[i]));
            escrow.createDeal(tokenId, buyer, PRICE, DEPOSIT, fundBy, notarizeBy, TERMS);
            vm.prank(enforcer);
            registry.setRestriction(tokenId, flags[i], false, BASIS);
        }
    }

    function test_ExpiredTermStopsNewOffers() public {
        uint256 leased = _mintParcel("DEMO-0009", seller, _noCoHolders(), uint64(block.timestamp + 1 days));
        vm.warp(block.timestamp + 2 days);
        vm.prank(seller);
        vm.expectRevert(LandRegistry.TermExpired.selector);
        escrow.createDeal(leased, buyer, PRICE, DEPOSIT, uint64(block.timestamp + 1 days), uint64(block.timestamp + 2 days), TERMS);
    }

    function test_ConstructorRejectsZeroAddresses() public {
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        new LandEscrow(address(0), registry, vnd, treasury);
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        new LandEscrow(admin, registry, IERC20(address(0)), treasury);
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        new LandEscrow(admin, registry, vnd, address(0));
    }

    function test_UnknownDealReadsAsNone() public view {
        assertEq(uint8(escrow.dealOf(999).state), uint8(LandEscrow.State.NONE));
    }
}

contract LandEscrowFundingGuardsTest is LandFixture {
    uint256 internal tokenId;
    uint256 internal dealId;

    function setUp() public override {
        super.setUp();
        tokenId = _mintPlain("DEMO-0001");
        dealId = _createDeal(tokenId);
        _lockFunds(buyer, PRICE + BUYER_FEE);
    }

    function test_OnlyBuyerDepositsAgreedPriceAndTerms() public {
        vm.prank(seller);
        vm.expectRevert(LandEscrow.NotParty.selector);
        escrow.placeDeposit(dealId, PRICE, TERMS);
        vm.startPrank(buyer);
        vm.expectRevert(LandEscrow.TermsMismatch.selector);
        escrow.placeDeposit(dealId, PRICE - 1, TERMS);
        vm.expectRevert(LandEscrow.TermsMismatch.selector);
        escrow.placeDeposit(dealId, PRICE, keccak256("edited terms"));
        vm.stopPrank();
    }

    function test_DepositAfterFundDeadlineIsTooLate() public {
        vm.warp(block.timestamp + FUND_WINDOW);
        vm.prank(buyer);
        vm.expectRevert(LandEscrow.TooLate.selector);
        escrow.placeDeposit(dealId, PRICE, TERMS);
    }

    function test_DepositFailsIfSellerNoLongerHolds() public {
        _proposeAndApprove(_change(LandRegistry.ChangeKind.TRANSFER_NON_SALE, tokenId, heir));
        vm.prank(buyer);
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        escrow.placeDeposit(dealId, PRICE, TERMS);
    }

    function test_DepositFailsIfBuyerLostEligibility() public {
        vm.prank(officer);
        identity.setActive(BUYER_ID, false, REASON);
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(LandEscrow.NotVerified.selector, buyer));
        escrow.placeDeposit(dealId, PRICE, TERMS);
    }

    function test_DepositFailsWhenNewRestrictionAppears() public {
        vm.prank(enforcer);
        registry.setRestriction(tokenId, FLAG_SEIZURE, true, BASIS);
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(LandRegistry.Blocked.selector, tokenId, FLAG_SEIZURE));
        escrow.placeDeposit(dealId, PRICE, TERMS);
    }

    function test_SecondBuyerCannotDepositOnLockedParcel() public {
        vm.prank(seller);
        uint256 rival = escrow.createDeal(
            tokenId, heir, PRICE, DEPOSIT, uint64(block.timestamp + FUND_WINDOW), uint64(block.timestamp + NOTARIZE_WINDOW), TERMS
        );
        vm.prank(buyer);
        escrow.placeDeposit(dealId, PRICE, TERMS);

        _lockFunds(heir, PRICE);
        vm.prank(heir);
        vm.expectRevert(abi.encodeWithSelector(LandRegistry.InDeal.selector, tokenId, dealId));
        escrow.placeDeposit(rival, PRICE, TERMS);
    }

    function test_DepositWithoutEnoughReceiptsFails() public {
        address poorBuyer = heir;
        vm.prank(seller);
        uint256 poorDeal = escrow.createDeal(
            tokenId, poorBuyer, PRICE, DEPOSIT, uint64(block.timestamp + FUND_WINDOW), uint64(block.timestamp + NOTARIZE_WINDOW), TERMS
        );
        _lockFunds(poorBuyer, DEPOSIT - 1);
        vm.prank(poorBuyer);
        vm.expectRevert(
            abi.encodeWithSelector(IERC20Errors.ERC20InsufficientBalance.selector, poorBuyer, DEPOSIT - 1, DEPOSIT)
        );
        escrow.placeDeposit(poorDeal, PRICE, TERMS);
    }

    function test_BalanceRules() public {
        vm.prank(buyer);
        escrow.placeDeposit(dealId, PRICE, TERMS);
        vm.prank(seller);
        vm.expectRevert(LandEscrow.NotParty.selector);
        escrow.fundBalance(dealId);

        vm.prank(bank);
        vnd.payout(buyer, PRICE + BUYER_FEE - DEPOSIT, keccak256("drain"));
        vm.prank(buyer);
        vm.expectRevert(
            abi.encodeWithSelector(IERC20Errors.ERC20InsufficientBalance.selector, buyer, 0, PRICE - DEPOSIT)
        );
        escrow.fundBalance(dealId);

        vm.warp(block.timestamp + FUND_WINDOW);
        vm.prank(buyer);
        vm.expectRevert(LandEscrow.TooLate.selector);
        escrow.fundBalance(dealId);
    }
}

contract LandEscrowStepGuardsTest is LandFixture {
    function test_StepsCannotBeSkipped() public {
        (, uint256 dealId) = _dealAt(LandEscrow.State.DEPOSITED);
        vm.prank(notary);
        _expectBadState(LandEscrow.State.DEPOSITED);
        escrow.attestNotarized(dealId, CONTRACT_DOC);
        vm.prank(taxOfficer);
        _expectBadState(LandEscrow.State.DEPOSITED);
        escrow.attestTaxNotice(dealId, 1, 1, TAX_NOTICE);
        vm.prank(officer);
        _expectBadState(LandEscrow.State.DEPOSITED);
        escrow.submitRegistration(dealId, NEW_CERT, NEW_RECORD, _noCoHolders());
        vm.prank(approver);
        _expectBadState(LandEscrow.State.DEPOSITED);
        escrow.approveAndSettle(dealId, REGISTRY_REF);
        vm.prank(buyer);
        _expectBadState(LandEscrow.State.DEPOSITED);
        escrow.payObligation(dealId);
        vm.prank(buyer);
        _expectBadState(LandEscrow.State.DEPOSITED);
        escrow.placeDeposit(dealId, PRICE, TERMS);
    }

    function test_NotaryNeedsEvidenceBeforeDeadline() public {
        (, uint256 dealId) = _dealAt(LandEscrow.State.FUNDED);
        vm.startPrank(notary);
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        escrow.attestNotarized(dealId, bytes32(0));
        vm.warp(block.timestamp + NOTARIZE_WINDOW);
        vm.expectRevert(LandEscrow.TooLate.selector);
        escrow.attestNotarized(dealId, CONTRACT_DOC);
        vm.stopPrank();
    }

    function test_NotaryRechecksRestrictions() public {
        (uint256 tokenId, uint256 dealId) = _dealAt(LandEscrow.State.FUNDED);
        vm.prank(enforcer);
        registry.setRestriction(tokenId, FLAG_INJUNCTION, true, BASIS);
        vm.prank(notary);
        vm.expectRevert(abi.encodeWithSelector(LandRegistry.Blocked.selector, tokenId, FLAG_INJUNCTION));
        escrow.attestNotarized(dealId, CONTRACT_DOC);
    }

    function test_TaxNoticeAndRegistrationNeedEvidence() public {
        (, uint256 dealId) = _dealAt(LandEscrow.State.NOTARIZED);
        vm.prank(taxOfficer);
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        escrow.attestTaxNotice(dealId, SELLER_TAX, BUYER_FEE, bytes32(0));

        _advanceTo(dealId, LandEscrow.State.TAX_PAID);
        vm.startPrank(officer);
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        escrow.submitRegistration(dealId, bytes32(0), NEW_RECORD, _noCoHolders());
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        escrow.submitRegistration(dealId, NEW_CERT, bytes32(0), _noCoHolders());
        vm.stopPrank();
    }

    function test_SettlementNeedsRefAndADifferentApprover() public {
        (, uint256 dealId) = _dealAt(LandEscrow.State.REGISTERING);
        vm.prank(approver);
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        escrow.approveAndSettle(dealId, bytes32(0));

        bytes32 approverRole = escrow.APPROVER_ROLE();
        vm.prank(admin);
        escrow.grantRole(approverRole, officer);
        vm.prank(officer);
        vm.expectRevert(LandEscrow.SamePerson.selector);
        escrow.approveAndSettle(dealId, REGISTRY_REF);
    }

    function test_CannotSettleTwice() public {
        (, uint256 dealId) = _dealAt(LandEscrow.State.SETTLED);
        vm.prank(approver);
        _expectBadState(LandEscrow.State.SETTLED);
        escrow.approveAndSettle(dealId, REGISTRY_REF);
    }

    function test_BuyerLosingEligibilityBeforeSettlementRevertsEverything() public {
        (uint256 tokenId, uint256 dealId) = _dealAt(LandEscrow.State.REGISTERING);
        vm.prank(officer);
        identity.setActive(BUYER_ID, false, REASON);
        vm.prank(approver);
        vm.expectRevert(abi.encodeWithSelector(LandRegistry.NotVerified.selector, buyer));
        escrow.approveAndSettle(dealId, REGISTRY_REF);
        assertEq(registry.ownerOf(tokenId), seller);
        assertEq(vnd.balanceOf(address(escrow)), PRICE);
        assertEq(uint8(_state(dealId)), uint8(LandEscrow.State.REGISTERING));
    }

    /// Seizure lands right before the approver signs: nothing moves; after lifting it settles.
    function test_SeizureJustBeforeSettlementRevertsThenSettlesAfterLift() public {
        uint32[4] memory flags = [FLAG_DISPUTE, FLAG_SEIZURE, FLAG_INJUNCTION, FLAG_RECOVERY_DECISION];
        (uint256 tokenId, uint256 dealId) = _dealAt(LandEscrow.State.REGISTERING);
        for (uint256 i; i < flags.length; ++i) {
            vm.prank(enforcer);
            registry.setRestriction(tokenId, flags[i], true, BASIS);
            vm.prank(approver);
            vm.expectRevert(abi.encodeWithSelector(LandRegistry.Blocked.selector, tokenId, flags[i]));
            escrow.approveAndSettle(dealId, REGISTRY_REF);

            assertEq(registry.ownerOf(tokenId), seller);
            assertEq(vnd.balanceOf(address(escrow)), PRICE);
            assertEq(vnd.balanceOf(seller), 0);
            assertEq(escrow.dealOf(dealId).held, PRICE);
            vm.prank(enforcer);
            registry.setRestriction(tokenId, flags[i], false, BASIS);
        }
        _settle(dealId);
        assertEq(registry.ownerOf(tokenId), buyer);
        assertEq(vnd.balanceOf(seller), PRICE);
    }

    function test_ExpiredTermBlocksSettlement() public {
        uint256 tokenId = _mintParcel("DEMO-0009", seller, _noCoHolders(), uint64(block.timestamp + 60 days));
        uint256 dealId = _createDeal(tokenId);
        _advanceTo(dealId, LandEscrow.State.REGISTERING);
        vm.warp(block.timestamp + 61 days);
        vm.prank(approver);
        vm.expectRevert(LandRegistry.TermExpired.selector);
        escrow.approveAndSettle(dealId, REGISTRY_REF);
    }
}
