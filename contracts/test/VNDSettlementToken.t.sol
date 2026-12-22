// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {LandFixture} from "./LandFixture.sol";
import {VNDSettlementToken} from "../src/VNDSettlementToken.sol";

contract VNDSettlementTokenTest is LandFixture {
    bytes32 internal constant REF = keccak256("bank:ref-1");

    function test_Metadata() public view {
        assertEq(vnd.name(), "VND Lock Receipt");
        assertEq(vnd.symbol(), "VNDL");
        assertEq(vnd.decimals(), 0);
    }

    function test_LockAndPayoutMoveSupply() public {
        vm.expectEmit(address(vnd));
        emit VNDSettlementToken.FundsLocked(buyer, 500, REF);
        vm.prank(bank);
        vnd.lock(buyer, 500, REF);
        assertEq(vnd.balanceOf(buyer), 500);
        assertEq(vnd.totalSupply(), 500);

        bytes32 payoutRef = keccak256("bank:ref-2");
        vm.expectEmit(address(vnd));
        emit VNDSettlementToken.FundsPaidOut(buyer, 200, payoutRef);
        vm.prank(bank);
        vnd.payout(buyer, 200, payoutRef);
        assertEq(vnd.totalSupply(), 300);
    }

    function test_BankRefIsSingleUseAcrossLockAndPayout() public {
        vm.startPrank(bank);
        vnd.lock(buyer, 500, REF);
        vm.expectRevert(VNDSettlementToken.RefAlreadyUsed.selector);
        vnd.lock(buyer, 500, REF);
        vm.expectRevert(VNDSettlementToken.RefAlreadyUsed.selector);
        vnd.payout(buyer, 100, REF);
        vm.stopPrank();
        assertTrue(vnd.bankRefUsed(REF));
    }

    function test_LockRejectsZeroValues() public {
        vm.startPrank(bank);
        vm.expectRevert(VNDSettlementToken.InvalidInput.selector);
        vnd.lock(address(0), 1, REF);
        vm.expectRevert(VNDSettlementToken.InvalidInput.selector);
        vnd.lock(buyer, 0, REF);
        vm.expectRevert(VNDSettlementToken.InvalidInput.selector);
        vnd.payout(buyer, 1, bytes32(0));
        vm.stopPrank();
    }

    function test_ReceiptsDoNotMoveBetweenUsers() public {
        _lockFunds(buyer, 1_000);
        vm.prank(buyer);
        vm.expectRevert(VNDSettlementToken.ClosedLoop.selector);
        vnd.transfer(seller, 1);

        vm.prank(buyer);
        vnd.approve(outsider, 1_000);
        vm.prank(outsider);
        vm.expectRevert(VNDSettlementToken.ClosedLoop.selector);
        vnd.transferFrom(buyer, outsider, 1);
    }

    function test_EscrowCanPullReceipts() public {
        _lockFunds(buyer, 1_000);
        vm.prank(address(escrow));
        vnd.transferFrom(buyer, address(escrow), 400);
        assertEq(vnd.balanceOf(address(escrow)), 400);
        vm.prank(address(escrow));
        vnd.transfer(seller, 400);
        assertEq(vnd.balanceOf(seller), 400);
    }

    function test_ConstructorRejectsZeroAdmin() public {
        vm.expectRevert(VNDSettlementToken.InvalidInput.selector);
        new VNDSettlementToken(address(0));
    }
}
