// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {LandFixture} from "./LandFixture.sol";
import {IdentityRegistry} from "../src/IdentityRegistry.sol";

contract IdentityRegistryTest is LandFixture {
    bytes32 internal constant NEW_ID = keccak256("id-new");

    function test_RegisterBindsWalletBothWays() public {
        address wallet = makeAddr("newcomer");
        uint64 validUntil = uint64(block.timestamp + 10 days);
        vm.expectEmit(address(identity));
        emit IdentityRegistry.IdentityRegistered(NEW_ID, wallet, validUntil, false);
        vm.prank(officer);
        identity.register(NEW_ID, wallet, validUntil, false);

        assertEq(identity.walletOf(NEW_ID), wallet);
        assertEq(identity.identityOf(wallet), NEW_ID);
        assertTrue(identity.isVerified(wallet));
        assertFalse(identity.canReceive(wallet));
    }

    function test_RegisterRejectsBadInput() public {
        uint64 validUntil = uint64(block.timestamp + 1 days);
        vm.startPrank(officer);
        vm.expectRevert(IdentityRegistry.InvalidInput.selector);
        identity.register(bytes32(0), outsider, validUntil, true);
        vm.expectRevert(IdentityRegistry.InvalidInput.selector);
        identity.register(NEW_ID, address(0), validUntil, true);
        vm.expectRevert(IdentityRegistry.InvalidInput.selector);
        identity.register(NEW_ID, outsider, uint64(block.timestamp), true);
        vm.stopPrank();
    }

    function test_OneWalletPerIdentityAndOneIdentityPerWallet() public {
        uint64 validUntil = uint64(block.timestamp + 1 days);
        vm.startPrank(officer);
        vm.expectRevert(IdentityRegistry.IdentityExists.selector);
        identity.register(SELLER_ID, outsider, validUntil, true);
        vm.expectRevert(IdentityRegistry.WalletInUse.selector);
        identity.register(NEW_ID, seller, validUntil, true);
        vm.stopPrank();
    }

    function test_ExpiryAndDeactivationRevokeVerification() public {
        assertTrue(identity.isVerified(seller));
        vm.warp(block.timestamp + IDENTITY_VALIDITY + 1);
        assertFalse(identity.isVerified(seller));
        assertFalse(identity.canReceive(seller));
    }

    function test_SetActiveTogglesVerification() public {
        vm.expectEmit(address(identity));
        emit IdentityRegistry.IdentityStatusChanged(BUYER_ID, false, REASON);
        vm.prank(officer);
        identity.setActive(BUYER_ID, false, REASON);
        assertFalse(identity.isVerified(buyer));

        vm.prank(officer);
        identity.setActive(BUYER_ID, true, REASON);
        assertTrue(identity.canReceive(buyer));
    }

    function test_SetActiveRejectsMissingReasonAndUnknownId() public {
        vm.startPrank(officer);
        vm.expectRevert(IdentityRegistry.InvalidInput.selector);
        identity.setActive(BUYER_ID, false, bytes32(0));
        vm.expectRevert(IdentityRegistry.UnknownIdentity.selector);
        identity.setActive(NEW_ID, false, REASON);
        vm.stopPrank();
    }

    function test_ReplaceWalletInvalidatesOldWalletImmediately() public {
        address newWallet = makeAddr("seller-new-phone");
        vm.expectEmit(address(identity));
        emit IdentityRegistry.WalletReplaced(SELLER_ID, seller, newWallet, REASON);
        vm.prank(officer);
        identity.replaceWallet(SELLER_ID, newWallet, REASON);

        assertFalse(identity.isVerified(seller));
        assertTrue(identity.isVerified(newWallet));
        assertEq(identity.walletOf(SELLER_ID), newWallet);
        assertEq(identity.identityOf(seller), SELLER_ID, "old wallet still traces to the same person");
    }

    function test_ReplaceWalletRejectsBadInput() public {
        vm.startPrank(officer);
        vm.expectRevert(IdentityRegistry.InvalidInput.selector);
        identity.replaceWallet(SELLER_ID, address(0), REASON);
        vm.expectRevert(IdentityRegistry.InvalidInput.selector);
        identity.replaceWallet(SELLER_ID, outsider, bytes32(0));
        vm.expectRevert(IdentityRegistry.UnknownIdentity.selector);
        identity.replaceWallet(NEW_ID, outsider, REASON);
        vm.expectRevert(IdentityRegistry.WalletInUse.selector);
        identity.replaceWallet(SELLER_ID, buyer, REASON);
        vm.stopPrank();
    }

    function test_UnknownWalletIsNotVerified() public view {
        assertFalse(identity.isVerified(outsider));
        assertFalse(identity.canReceive(outsider));
        assertEq(identity.identityOf(outsider), bytes32(0));
    }

    function test_ConstructorRejectsZeroAdmin() public {
        vm.expectRevert(IdentityRegistry.InvalidInput.selector);
        new IdentityRegistry(address(0));
    }
}
