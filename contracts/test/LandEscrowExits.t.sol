// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {LandFixture} from "./LandFixture.sol";
import {LandEscrow} from "../src/LandEscrow.sol";

/// Every way into REFUNDED: exact amounts per side, parcel unlocked, deal terminal.
contract LandEscrowExitsTest is LandFixture {
    uint256 internal constant SPLIT = 100_000_000;

    function _assertRefunded(uint256 tokenId, uint256 dealId) internal view {
        assertEq(uint8(_state(dealId)), uint8(LandEscrow.State.REFUNDED));
        assertEq(escrow.dealOf(dealId).held, 0);
        assertEq(vnd.balanceOf(address(escrow)), 0);
        assertEq(registry.parcelOf(tokenId).activeDeal, 0, "parcel unlocked");
        assertEq(registry.ownerOf(tokenId), seller, "record never moved");
    }

    function _expectRefunded(uint256 dealId, uint256 toBuyer, uint256 toSeller, bytes32 reason) internal {
        vm.expectEmit(address(escrow));
        emit LandEscrow.Refunded(dealId, toBuyer, toSeller, reason);
    }

    // ------------------------------------------------------------------ CREATED

    function test_EitherSideWithdrawsOfferWithZeroRefund() public {
        uint256 tokenId = _mintPlain("DEMO-0001");
        uint256 first = _createDeal(tokenId);
        _expectRefunded(first, 0, 0, bytes32(0));
        vm.prank(seller);
        escrow.withdrawOffer(first);
        _assertRefunded(tokenId, first);

        uint256 second = _createDeal(tokenId);
        vm.prank(outsider);
        vm.expectRevert(LandEscrow.NotParty.selector);
        escrow.withdrawOffer(second);
        vm.prank(buyer);
        escrow.withdrawOffer(second);
        assertEq(uint8(_state(second)), uint8(LandEscrow.State.REFUNDED));
    }

    function test_WithdrawOnlyBeforeDeposit() public {
        (, uint256 dealId) = _dealAt(LandEscrow.State.DEPOSITED);
        vm.prank(seller);
        _expectBadState(LandEscrow.State.DEPOSITED);
        escrow.withdrawOffer(dealId);
    }

    // ------------------------------------------------------------------ timeouts

    function test_BuyerMissesFundDeadlineDepositGoesToSeller() public {
        (uint256 tokenId, uint256 dealId) = _dealAt(LandEscrow.State.DEPOSITED);
        vm.prank(seller);
        vm.expectRevert(LandEscrow.NotYet.selector);
        escrow.claimTimeout(dealId);

        vm.warp(block.timestamp + FUND_WINDOW);
        _expectRefunded(dealId, 0, DEPOSIT, bytes32(0));
        vm.prank(seller);
        escrow.claimTimeout(dealId);
        _assertRefunded(tokenId, dealId);
        assertEq(vnd.balanceOf(seller), DEPOSIT);
        assertEq(vnd.balanceOf(buyer), PRICE + BUYER_FEE - DEPOSIT);
    }

    function test_NotarizationDeadlinePassedBuyerGetsEverythingBack() public {
        (uint256 tokenId, uint256 dealId) = _dealAt(LandEscrow.State.FUNDED);
        vm.prank(buyer);
        vm.expectRevert(LandEscrow.NotYet.selector);
        escrow.claimTimeout(dealId);

        vm.warp(block.timestamp + NOTARIZE_WINDOW);
        _expectRefunded(dealId, PRICE, 0, bytes32(0));
        vm.prank(buyer);
        escrow.claimTimeout(dealId);
        _assertRefunded(tokenId, dealId);
        assertEq(vnd.balanceOf(buyer), PRICE + BUYER_FEE);
    }

    function test_TimeoutRules() public {
        (, uint256 dealId) = _dealAt(LandEscrow.State.NOTARIZED);
        vm.prank(outsider);
        vm.expectRevert(LandEscrow.NotParty.selector);
        escrow.claimTimeout(dealId);
        vm.warp(block.timestamp + NOTARIZE_WINDOW);
        vm.prank(buyer);
        _expectBadState(LandEscrow.State.NOTARIZED);
        escrow.claimTimeout(dealId);
    }

    // ------------------------------------------------------------------ mutual cancellation

    function test_MutualCancelNeedsMatchingVotes() public {
        (uint256 tokenId, uint256 dealId) = _dealAt(LandEscrow.State.DEPOSITED);
        vm.expectEmit(address(escrow));
        emit LandEscrow.CancelVoted(dealId, seller, SPLIT);
        vm.prank(seller);
        escrow.voteCancel(dealId, SPLIT);
        vm.prank(buyer);
        escrow.voteCancel(dealId, SPLIT / 2);
        assertEq(uint8(_state(dealId)), uint8(LandEscrow.State.DEPOSITED), "different amounts do not cancel");
        assertEq(escrow.dealOf(dealId).votes.sellerShareByBuyer, SPLIT / 2);

        _expectRefunded(dealId, DEPOSIT - SPLIT, SPLIT, bytes32(0));
        vm.prank(buyer);
        escrow.voteCancel(dealId, SPLIT);
        _assertRefunded(tokenId, dealId);
        assertEq(vnd.balanceOf(seller), SPLIT);
    }

    function test_MutualCancelAfterFundingReturnsTheRest() public {
        (uint256 tokenId, uint256 dealId) = _dealAt(LandEscrow.State.FUNDED);
        vm.prank(buyer);
        escrow.voteCancel(dealId, 0);
        vm.prank(seller);
        escrow.voteCancel(dealId, 0);
        _assertRefunded(tokenId, dealId);
        assertEq(vnd.balanceOf(buyer), PRICE + BUYER_FEE);
    }

    function test_VoteExpiresWhenStateChanges() public {
        (, uint256 dealId) = _dealAt(LandEscrow.State.DEPOSITED);
        vm.prank(seller);
        escrow.voteCancel(dealId, SPLIT);
        _fund(dealId);
        vm.prank(buyer);
        escrow.voteCancel(dealId, SPLIT);
        assertEq(uint8(_state(dealId)), uint8(LandEscrow.State.FUNDED), "stale seller vote is ignored");
    }

    function test_VoteRules() public {
        (, uint256 dealId) = _dealAt(LandEscrow.State.DEPOSITED);
        vm.prank(outsider);
        vm.expectRevert(LandEscrow.NotParty.selector);
        escrow.voteCancel(dealId, 0);
        vm.prank(seller);
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        escrow.voteCancel(dealId, DEPOSIT + 1);
        _advanceTo(dealId, LandEscrow.State.NOTARIZED);
        vm.prank(seller);
        _expectBadState(LandEscrow.State.NOTARIZED);
        escrow.voteCancel(dealId, 0);
    }

    // ------------------------------------------------------------------ notarial cancellation

    function test_NotarialCancellationFromEachSignedState() public {
        LandEscrow.State[3] memory states =
            [LandEscrow.State.NOTARIZED, LandEscrow.State.TAX_NOTICED, LandEscrow.State.TAX_PAID];
        for (uint256 i; i < states.length; ++i) {
            uint256 tokenId = _mintPlain(string(abi.encodePacked("DEMO-10", vm.toString(i))));
            uint256 dealId = _createDeal(tokenId);
            _advanceTo(dealId, states[i]);
            uint256 buyerBefore = vnd.balanceOf(buyer);
            uint256 sellerBefore = vnd.balanceOf(seller);

            _expectRefunded(dealId, PRICE - SPLIT, SPLIT, CONTRACT_DOC);
            vm.prank(notary);
            escrow.attestContractCancelled(dealId, SPLIT, CONTRACT_DOC);
            assertEq(uint8(_state(dealId)), uint8(LandEscrow.State.REFUNDED));
            assertEq(registry.parcelOf(tokenId).activeDeal, 0);
            assertEq(vnd.balanceOf(buyer) - buyerBefore, PRICE - SPLIT);
            assertEq(vnd.balanceOf(seller) - sellerBefore, SPLIT);
        }
        assertEq(vnd.balanceOf(address(escrow)), 0);
    }

    function test_NotarialCancellationRules() public {
        (, uint256 dealId) = _dealAt(LandEscrow.State.FUNDED);
        vm.prank(notary);
        _expectBadState(LandEscrow.State.FUNDED);
        escrow.attestContractCancelled(dealId, 0, CONTRACT_DOC);
        _notarize(dealId);
        vm.startPrank(notary);
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        escrow.attestContractCancelled(dealId, DEPOSIT + 1, CONTRACT_DOC);
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        escrow.attestContractCancelled(dealId, 0, bytes32(0));
        vm.stopPrank();
    }

    // ------------------------------------------------------------------ registration rejected

    function test_RejectionRefundsPurchaseMoneyInFull() public {
        LandEscrow.State[2] memory states = [LandEscrow.State.TAX_PAID, LandEscrow.State.REGISTERING];
        for (uint256 i; i < states.length; ++i) {
            uint256 tokenId = _mintPlain(string(abi.encodePacked("DEMO-20", vm.toString(i))));
            uint256 dealId = _createDeal(tokenId);
            _advanceTo(dealId, states[i]);
            uint256 buyerBefore = vnd.balanceOf(buyer);
            _expectRefunded(dealId, PRICE, 0, REASON);
            vm.prank(approver);
            escrow.rejectRegistration(dealId, REASON);
            assertEq(vnd.balanceOf(buyer) - buyerBefore, PRICE);
            assertEq(registry.parcelOf(tokenId).activeDeal, 0);
        }
    }

    function test_RejectionRules() public {
        (, uint256 dealId) = _dealAt(LandEscrow.State.NOTARIZED);
        vm.prank(approver);
        _expectBadState(LandEscrow.State.NOTARIZED);
        escrow.rejectRegistration(dealId, REASON);

        _advanceTo(dealId, LandEscrow.State.REGISTERING);
        vm.prank(approver);
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        escrow.rejectRegistration(dealId, bytes32(0));

        bytes32 approverRole = escrow.APPROVER_ROLE();
        vm.prank(admin);
        escrow.grantRole(approverRole, officer);
        vm.prank(officer);
        vm.expectRevert(LandEscrow.SamePerson.selector);
        escrow.rejectRegistration(dealId, REASON);
    }

    // ------------------------------------------------------------------ disputes

    function test_DisputeResumesAtPreviousState() public {
        (, uint256 dealId) = _dealAt(LandEscrow.State.NOTARIZED);
        vm.prank(buyer);
        escrow.openDispute(dealId, REASON);
        assertEq(uint8(_state(dealId)), uint8(LandEscrow.State.DISPUTED));
        assertEq(uint8(escrow.dealOf(dealId).stateBeforeDispute), uint8(LandEscrow.State.NOTARIZED));

        vm.prank(arbiter);
        escrow.resolveDispute(dealId, true, 0, REASON);
        assertEq(uint8(_state(dealId)), uint8(LandEscrow.State.NOTARIZED));
        _advanceTo(dealId, LandEscrow.State.SETTLED);
    }

    function test_DisputeSplitRefundsUpToHeldAmount() public {
        (uint256 tokenId, uint256 dealId) = _dealAt(LandEscrow.State.FUNDED);
        vm.prank(seller);
        escrow.openDispute(dealId, REASON);
        vm.startPrank(arbiter);
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        escrow.resolveDispute(dealId, false, PRICE + 1, REASON);
        _expectRefunded(dealId, PRICE - SPLIT * 5, SPLIT * 5, REASON);
        escrow.resolveDispute(dealId, false, SPLIT * 5, REASON);
        vm.stopPrank();
        _assertRefunded(tokenId, dealId);
    }

    function test_DisputeRules() public {
        uint256 tokenId = _mintPlain("DEMO-0001");
        uint256 dealId = _createDeal(tokenId);
        vm.prank(buyer);
        _expectBadState(LandEscrow.State.CREATED);
        escrow.openDispute(dealId, REASON);

        _advanceTo(dealId, LandEscrow.State.DEPOSITED);
        vm.prank(outsider);
        vm.expectRevert(LandEscrow.NotParty.selector);
        escrow.openDispute(dealId, REASON);
        vm.prank(buyer);
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        escrow.openDispute(dealId, bytes32(0));

        vm.prank(arbiter);
        _expectBadState(LandEscrow.State.DEPOSITED);
        escrow.resolveDispute(dealId, true, 0, REASON);

        vm.prank(buyer);
        escrow.openDispute(dealId, REASON);
        vm.startPrank(arbiter);
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        escrow.resolveDispute(dealId, true, 0, bytes32(0));
        vm.expectRevert(LandEscrow.InvalidInput.selector);
        escrow.resolveDispute(dealId, true, 1, REASON);
        vm.stopPrank();
    }

    /// Once the officer submits the registration, nobody can freeze the money with a dispute.
    function test_NoDisputeWhileRegistering() public {
        (, uint256 dealId) = _dealAt(LandEscrow.State.REGISTERING);
        vm.prank(buyer);
        _expectBadState(LandEscrow.State.REGISTERING);
        escrow.openDispute(dealId, REASON);
    }

    // ------------------------------------------------------------------ terminal states

    function test_RefundedDealIsFinalAndParcelCanBeSoldAgain() public {
        (uint256 tokenId, uint256 dealId) = _dealAt(LandEscrow.State.FUNDED);
        vm.warp(block.timestamp + NOTARIZE_WINDOW);
        vm.prank(buyer);
        escrow.claimTimeout(dealId);

        vm.prank(buyer);
        _expectBadState(LandEscrow.State.REFUNDED);
        escrow.claimTimeout(dealId);
        vm.prank(buyer);
        _expectBadState(LandEscrow.State.REFUNDED);
        escrow.openDispute(dealId, REASON);

        uint256 next = _createDeal(tokenId);
        _advanceTo(next, LandEscrow.State.SETTLED);
        assertEq(registry.ownerOf(tokenId), buyer);
    }
}
