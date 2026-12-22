// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Vm} from "forge-std/Vm.sol";
import {LandFixture} from "./LandFixture.sol";
import {LandEscrow} from "../src/LandEscrow.sol";
import {LandRegistry} from "../src/LandRegistry.sol";

contract LandEscrowFlowsTest is LandFixture {
    function test_StandardSaleMovesMoneyAndRecordTogether() public {
        uint256 tokenId = _mintPlain("DEMO-0001");
        uint256 dealId = _createDeal(tokenId);
        assertEq(uint8(_state(dealId)), uint8(LandEscrow.State.CREATED));

        _deposit(dealId);
        assertEq(vnd.balanceOf(address(escrow)), DEPOSIT);
        assertEq(registry.parcelOf(tokenId).activeDeal, dealId);
        _fund(dealId);
        assertEq(vnd.balanceOf(address(escrow)), PRICE);
        assertEq(escrow.dealOf(dealId).held, PRICE);
        assertEq(vnd.balanceOf(seller), 0, "seller receives nothing before registration");

        _notarize(dealId);
        _taxNotice(dealId);
        _payTaxes(dealId);
        assertEq(vnd.balanceOf(treasury), SELLER_TAX + BUYER_FEE);
        assertEq(vnd.balanceOf(address(escrow)), PRICE, "taxes never touch the purchase money");

        _submit(dealId);
        assertEq(registry.ownerOf(tokenId), seller);

        vm.expectEmit(address(escrow));
        emit LandEscrow.Settled(dealId, tokenId, seller, buyer, PRICE, 0);
        _settle(dealId);

        assertEq(registry.ownerOf(tokenId), buyer);
        assertEq(vnd.balanceOf(seller), PRICE);
        assertEq(vnd.balanceOf(buyer), 0);
        assertEq(vnd.balanceOf(address(escrow)), 0);
        LandRegistry.Parcel memory parcel = registry.parcelOf(tokenId);
        assertEq(parcel.activeDeal, 0);
        assertEq(parcel.certHash, NEW_CERT);
        assertEq(parcel.recordHash, NEW_RECORD);
        LandEscrow.Deal memory deal = escrow.dealOf(dealId);
        assertEq(uint8(deal.state), uint8(LandEscrow.State.SETTLED));
        assertEq(deal.held, 0);
    }

    /// The indexer relies on this order inside one transaction.
    function test_SettlementEmitsStateChangeBeforeRecordUpdateAndSettled() public {
        (, uint256 dealId) = _dealAt(LandEscrow.State.REGISTERING);
        vm.recordLogs();
        _settle(dealId);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        uint256 stateChanged = _indexOf(logs, LandEscrow.StateChanged.selector);
        uint256 recordUpdated = _indexOf(logs, LandRegistry.RecordUpdated.selector);
        uint256 settled = _indexOf(logs, LandEscrow.Settled.selector);
        assertLt(stateChanged, recordUpdated);
        assertLt(recordUpdated, settled);
    }

    function test_CoHeldLandNeedsEveryConsentFromTheRecord() public {
        bytes32[] memory coHolders = new bytes32[](2);
        coHolders[0] = SELLER_ID;
        coHolders[1] = CO_HOLDER_ID;
        uint256 tokenId = _mintParcel("DEMO-0002", seller, coHolders, 0);
        uint256 dealId = _createDeal(tokenId);
        assertEq(escrow.dealOf(dealId).consentsLeft, 1, "seller is not asked to consent to own offer");
        assertTrue(escrow.mustConsent(dealId, coHolder));
        assertFalse(escrow.mustConsent(dealId, buyer));
        assertFalse(escrow.mustConsent(dealId, outsider));

        _lockFunds(buyer, PRICE);
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(LandEscrow.MissingConsent.selector, 1));
        escrow.placeDeposit(dealId, PRICE, TERMS);

        vm.prank(coHolder);
        vm.expectRevert(LandEscrow.TermsMismatch.selector);
        escrow.consent(dealId, keccak256("other terms"));
        vm.prank(buyer);
        vm.expectRevert(LandEscrow.NotParty.selector);
        escrow.consent(dealId, TERMS);
        vm.prank(outsider);
        vm.expectRevert(abi.encodeWithSelector(LandEscrow.NotVerified.selector, outsider));
        escrow.consent(dealId, TERMS);

        vm.expectEmit(address(escrow));
        emit LandEscrow.Consented(dealId, coHolder);
        vm.prank(coHolder);
        escrow.consent(dealId, TERMS);
        assertFalse(escrow.mustConsent(dealId, coHolder));
        vm.prank(coHolder);
        vm.expectRevert(LandEscrow.NotParty.selector);
        escrow.consent(dealId, TERMS);

        vm.prank(buyer);
        escrow.placeDeposit(dealId, PRICE, TERMS);
        assertEq(uint8(_state(dealId)), uint8(LandEscrow.State.DEPOSITED));
    }

    /// Worked example: 3 billion price, 1 billion debt, seller keeps 1.94 billion after tax.
    function test_MortgagedLandRepaysLenderAndPaysSellerInOneStep() public {
        uint256 tokenId = _mintPlain("DEMO-0003");
        vm.prank(enforcer);
        registry.registerMortgage(tokenId, lender, BASIS);
        uint256 dealId = _createDeal(tokenId);
        _deposit(dealId);
        _fund(dealId);

        vm.prank(notary);
        vm.expectRevert(LandEscrow.MortgageNotReleased.selector);
        escrow.attestNotarized(dealId, CONTRACT_DOC);

        vm.expectEmit(address(escrow));
        emit LandEscrow.MortgageReleaseCommitted(dealId, lender, PAYOFF, BASIS);
        vm.prank(lender);
        escrow.commitMortgageRelease(dealId, PAYOFF, BASIS);

        _notarize(dealId);
        _taxNotice(dealId);
        _payTaxes(dealId);
        _submit(dealId);
        vm.expectEmit(address(escrow));
        emit LandEscrow.Settled(dealId, tokenId, seller, buyer, PRICE - PAYOFF, PAYOFF);
        _settle(dealId);

        assertEq(vnd.balanceOf(lender), PAYOFF);
        assertEq(vnd.balanceOf(seller), PRICE - PAYOFF);
        assertEq(PRICE - PAYOFF - SELLER_TAX, 1_940_000_000, "seller net after tax matches the document");
        assertEq(vnd.balanceOf(treasury), SELLER_TAX + BUYER_FEE);
        assertEq(registry.ownerOf(tokenId), buyer);
        LandRegistry.Parcel memory parcel = registry.parcelOf(tokenId);
        assertEq(parcel.mortgagee, address(0));
        assertEq(parcel.restrictions & FLAG_MORTGAGE, 0);
    }

    function test_MortgageCommitmentRules() public {
        uint256 tokenId = _mintPlain("DEMO-0003");
        uint256 dealId = _createDeal(tokenId);
        vm.prank(lender);
        _expectBadState(LandEscrow.State.CREATED);
        escrow.commitMortgageRelease(dealId, PAYOFF, BASIS);

        _deposit(dealId);
        vm.prank(lender);
        vm.expectRevert(LandEscrow.NotParty.selector);
        escrow.commitMortgageRelease(dealId, PAYOFF, BASIS);
    }

    function test_OnlyRegisteredLenderCommitsOnce() public {
        uint256 tokenId = _mintPlain("DEMO-0003");
        vm.prank(enforcer);
        registry.registerMortgage(tokenId, lender, BASIS);
        uint256 dealId = _createDeal(tokenId);
        _deposit(dealId);

        vm.prank(bank);
        vm.expectRevert(LandEscrow.NotParty.selector);
        escrow.commitMortgageRelease(dealId, PAYOFF, BASIS);
        vm.startPrank(lender);
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        escrow.commitMortgageRelease(dealId, PRICE + 1, BASIS);
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        escrow.commitMortgageRelease(dealId, PAYOFF, bytes32(0));
        escrow.commitMortgageRelease(dealId, PAYOFF, BASIS);
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        escrow.commitMortgageRelease(dealId, PAYOFF, BASIS);
        vm.stopPrank();
    }

    function test_PlanningZoneLandIsStillSold() public {
        uint256 tokenId = _mintPlain("DEMO-0004");
        vm.prank(enforcer);
        registry.setRestriction(tokenId, FLAG_INFO_PLANNING, true, BASIS);
        uint256 dealId = _createDeal(tokenId);
        _advanceTo(dealId, LandEscrow.State.SETTLED);
        assertEq(registry.ownerOf(tokenId), buyer);
    }

    function test_FullTaxExemptionSkipsNoticeStep() public {
        (uint256 tokenId, uint256 dealId) = _dealAt(LandEscrow.State.NOTARIZED);
        vm.prank(taxOfficer);
        escrow.attestTaxNotice(dealId, 0, 0, TAX_NOTICE);
        assertEq(uint8(_state(dealId)), uint8(LandEscrow.State.TAX_PAID));
        _submit(dealId);
        _settle(dealId);
        assertEq(registry.ownerOf(tokenId), buyer);
        assertEq(vnd.balanceOf(treasury), 0);
    }

    function test_SellerExemptBuyerPaysFeeOnly() public {
        (, uint256 dealId) = _dealAt(LandEscrow.State.NOTARIZED);
        vm.prank(taxOfficer);
        escrow.attestTaxNotice(dealId, 0, BUYER_FEE, TAX_NOTICE);
        vm.prank(seller);
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        escrow.payObligation(dealId);
        vm.expectEmit(address(escrow));
        emit LandEscrow.ObligationPaid(dealId, buyer, BUYER_FEE, TAX_NOTICE);
        vm.prank(buyer);
        escrow.payObligation(dealId);
        assertEq(uint8(_state(dealId)), uint8(LandEscrow.State.TAX_PAID));
    }

    function test_EachSidePaysOwnShareInAnyOrder() public {
        (, uint256 dealId) = _dealAt(LandEscrow.State.TAX_NOTICED);
        vm.prank(buyer);
        escrow.payObligation(dealId);
        assertEq(uint8(_state(dealId)), uint8(LandEscrow.State.TAX_NOTICED));
        vm.prank(buyer);
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        escrow.payObligation(dealId);
        vm.prank(outsider);
        vm.expectRevert(LandEscrow.NotParty.selector);
        escrow.payObligation(dealId);
        _lockFunds(seller, SELLER_TAX);
        vm.prank(seller);
        escrow.payObligation(dealId);
        assertEq(uint8(_state(dealId)), uint8(LandEscrow.State.TAX_PAID));
    }

    function test_DepositEqualToPriceNeedsNoBalancePayment() public {
        uint256 tokenId = _mintPlain("DEMO-0005");
        vm.prank(seller);
        uint256 dealId = escrow.createDeal(
            tokenId, buyer, PRICE, PRICE, uint64(block.timestamp + FUND_WINDOW), uint64(block.timestamp + NOTARIZE_WINDOW), TERMS
        );
        _deposit(dealId);
        _fund(dealId);
        assertEq(escrow.dealOf(dealId).held, PRICE);
    }

    function _indexOf(Vm.Log[] memory logs, bytes32 topic) private pure returns (uint256) {
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].topics[0] == topic) return i;
        }
        revert("event not found");
    }
}
