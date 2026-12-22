// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

/// @notice Binds wallets to random 32-byte identity ids. Holds no personal data.
/// @dev A wallet that was ever bound keeps pointing to its identity, so a replaced wallet can be
/// traced to the same person (needed for WALLET_RECOVERY) but is no longer verified.
contract IdentityRegistry is AccessControl {
    bytes32 public constant IDENTITY_ROLE = keccak256("IDENTITY_ROLE");

    struct Identity {
        address wallet;
        uint64 validUntil;
        bool active;
        bool canReceiveLand;
    }

    mapping(bytes32 id => Identity) private _identities;
    mapping(address wallet => bytes32 id) private _identityOfWallet;

    event IdentityRegistered(bytes32 indexed identityId, address indexed wallet, uint64 validUntil, bool canReceiveLand);
    event IdentityStatusChanged(bytes32 indexed identityId, bool active, bytes32 reasonHash);
    event WalletReplaced(bytes32 indexed identityId, address indexed oldWallet, address indexed newWallet, bytes32 evidenceHash);

    error InvalidInput();
    error WalletInUse();
    error IdentityExists();
    error UnknownIdentity();

    constructor(address admin) {
        if (admin == address(0)) revert InvalidInput();
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
    }

    function register(bytes32 id, address wallet, uint64 validUntil, bool canReceiveLand)
        external
        onlyRole(IDENTITY_ROLE)
    {
        if (id == bytes32(0) || wallet == address(0) || validUntil <= block.timestamp) revert InvalidInput();
        if (_identities[id].wallet != address(0)) revert IdentityExists();
        if (_identityOfWallet[wallet] != bytes32(0)) revert WalletInUse();
        _identities[id] = Identity(wallet, validUntil, true, canReceiveLand);
        _identityOfWallet[wallet] = id;
        emit IdentityRegistered(id, wallet, validUntil, canReceiveLand);
    }

    function setActive(bytes32 id, bool active, bytes32 reasonHash) external onlyRole(IDENTITY_ROLE) {
        if (reasonHash == bytes32(0)) revert InvalidInput();
        Identity storage identity = _existing(id);
        identity.active = active;
        emit IdentityStatusChanged(id, active, reasonHash);
    }

    function replaceWallet(bytes32 id, address newWallet, bytes32 evidenceHash) external onlyRole(IDENTITY_ROLE) {
        if (newWallet == address(0) || evidenceHash == bytes32(0)) revert InvalidInput();
        Identity storage identity = _existing(id);
        if (_identityOfWallet[newWallet] != bytes32(0)) revert WalletInUse();
        address oldWallet = identity.wallet;
        identity.wallet = newWallet;
        _identityOfWallet[newWallet] = id;
        emit WalletReplaced(id, oldWallet, newWallet, evidenceHash);
    }

    function walletOf(bytes32 id) external view returns (address) {
        return _identities[id].wallet;
    }

    function identityOf(address wallet) external view returns (bytes32) {
        return _identityOfWallet[wallet];
    }

    function isVerified(address wallet) public view returns (bool) {
        bytes32 id = _identityOfWallet[wallet];
        if (id == bytes32(0)) return false;
        Identity storage identity = _identities[id];
        return identity.wallet == wallet && identity.active && block.timestamp <= identity.validUntil;
    }

    function canReceive(address wallet) external view returns (bool) {
        return isVerified(wallet) && _identities[_identityOfWallet[wallet]].canReceiveLand;
    }

    function _existing(bytes32 id) private view returns (Identity storage identity) {
        identity = _identities[id];
        if (identity.wallet == address(0)) revert UnknownIdentity();
    }
}
