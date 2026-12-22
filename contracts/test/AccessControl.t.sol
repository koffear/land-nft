// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {LandFixture} from "./LandFixture.sol";
import {LandRegistry} from "../src/LandRegistry.sol";

/// Outsiders, and the admin who only manages roles, are refused by every role-gated function.
contract AccessControlTest is LandFixture {
    uint256 internal tokenId;
    uint256 internal dealId;

    function setUp() public override {
        super.setUp();
        tokenId = _mintPlain("DEMO-0001");
        dealId = _createDeal(tokenId);
    }

    function _expectUnauthorized(address caller, bytes32 role) internal {
        vm.prank(caller);
        vm.expectRevert(abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, caller, role));
    }

    function test_IdentityRegistryRoles() public {
        address[2] memory callers = [outsider, admin];
        bytes32 role = identity.IDENTITY_ROLE();
        address fresh = makeAddr("fresh");
        for (uint256 i; i < callers.length; ++i) {
            _expectUnauthorized(callers[i], role);
            identity.register(keccak256("x"), fresh, uint64(block.timestamp + 1 days), true);
            _expectUnauthorized(callers[i], role);
            identity.setActive(SELLER_ID, false, REASON);
            _expectUnauthorized(callers[i], role);
            identity.replaceWallet(SELLER_ID, fresh, REASON);
        }
    }

    function test_LandRegistryRoles() public {
        address[2] memory callers = [outsider, admin];
        LandRegistry.Change memory change = _mintChange("DEMO-0002", seller, _noCoHolders(), 0);
        bytes32[] memory none = _noCoHolders();
        bytes32 officerRole = registry.OFFICER_ROLE();
        bytes32 approverRole = registry.APPROVER_ROLE();
        bytes32 restrictionRole = registry.RESTRICTION_ROLE();
        bytes32 escrowRole = registry.ESCROW_ROLE();
        for (uint256 i; i < callers.length; ++i) {
            address caller = callers[i];
            _expectUnauthorized(caller, officerRole);
            registry.propose(change);
            _expectUnauthorized(caller, approverRole);
            registry.approveChange(1);
            _expectUnauthorized(caller, approverRole);
            registry.reject(1, REASON);
            _expectUnauthorized(caller, restrictionRole);
            registry.setRestriction(tokenId, FLAG_SEIZURE, true, BASIS);
            _expectUnauthorized(caller, restrictionRole);
            registry.registerMortgage(tokenId, lender, BASIS);
            _expectUnauthorized(caller, restrictionRole);
            registry.releaseMortgage(tokenId, BASIS);
            _expectUnauthorized(caller, escrowRole);
            registry.lockForDeal(tokenId, 1);
            _expectUnauthorized(caller, escrowRole);
            registry.unlockDeal(tokenId);
            _expectUnauthorized(caller, escrowRole);
            registry.settleSale(tokenId, buyer, NEW_CERT, NEW_RECORD, none, false, REGISTRY_REF);
        }
    }

    function test_TokenRoles() public {
        address[3] memory callers = [outsider, admin, address(escrow)];
        bytes32 bankRole = vnd.BANK_ROLE();
        for (uint256 i; i < callers.length; ++i) {
            _expectUnauthorized(callers[i], bankRole);
            vnd.lock(callers[i], 1, keccak256("ref"));
            _expectUnauthorized(callers[i], bankRole);
            vnd.payout(callers[i], 1, keccak256("ref"));
        }
    }

    function test_EscrowRoles() public {
        address[3] memory callers = [outsider, admin, seller];
        bytes32[] memory none = _noCoHolders();
        bytes32 notaryRole = escrow.NOTARY_ROLE();
        bytes32 taxRole = escrow.TAX_ROLE();
        bytes32 officerRole = escrow.OFFICER_ROLE();
        bytes32 approverRole = escrow.APPROVER_ROLE();
        bytes32 arbiterRole = escrow.ARBITER_ROLE();
        for (uint256 i; i < callers.length; ++i) {
            address caller = callers[i];
            _expectUnauthorized(caller, notaryRole);
            escrow.attestNotarized(dealId, CONTRACT_DOC);
            _expectUnauthorized(caller, notaryRole);
            escrow.attestContractCancelled(dealId, 0, CONTRACT_DOC);
            _expectUnauthorized(caller, taxRole);
            escrow.attestTaxNotice(dealId, 0, 0, TAX_NOTICE);
            _expectUnauthorized(caller, officerRole);
            escrow.submitRegistration(dealId, NEW_CERT, NEW_RECORD, none);
            _expectUnauthorized(caller, approverRole);
            escrow.approveAndSettle(dealId, REGISTRY_REF);
            _expectUnauthorized(caller, approverRole);
            escrow.rejectRegistration(dealId, REASON);
            _expectUnauthorized(caller, arbiterRole);
            escrow.resolveDispute(dealId, true, 0, REASON);
        }
    }

    function test_EscrowRoleOnRegistryAndTokenBelongsOnlyToEscrow() public view {
        assertTrue(registry.hasRole(registry.ESCROW_ROLE(), address(escrow)));
        assertTrue(vnd.hasRole(vnd.ESCROW_ROLE(), address(escrow)));
        assertFalse(registry.hasRole(registry.ESCROW_ROLE(), admin));
        assertFalse(vnd.hasRole(vnd.ESCROW_ROLE(), admin));
    }
}
