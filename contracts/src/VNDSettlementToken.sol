// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Receipt for VND that a bank has frozen. Not money: it cannot move between users,
/// only into or out of the escrow, and the bank issues and burns it against real accounts.
contract VNDSettlementToken is ERC20, AccessControl {
    bytes32 public constant BANK_ROLE = keccak256("BANK_ROLE");
    bytes32 public constant ESCROW_ROLE = keccak256("ESCROW_ROLE");

    mapping(bytes32 bankRef => bool) public bankRefUsed;

    event FundsLocked(address indexed account, uint256 amount, bytes32 indexed bankRef);
    event FundsPaidOut(address indexed account, uint256 amount, bytes32 indexed bankRef);

    error ClosedLoop();
    error RefAlreadyUsed();
    error InvalidInput();

    constructor(address admin) ERC20("VND Lock Receipt", "VNDL") {
        if (admin == address(0)) revert InvalidInput();
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
    }

    /// @dev VND has no fractional unit.
    function decimals() public pure override returns (uint8) {
        return 0;
    }

    function lock(address account, uint256 amount, bytes32 bankRef) external onlyRole(BANK_ROLE) {
        _useRef(account, amount, bankRef);
        _mint(account, amount);
        emit FundsLocked(account, amount, bankRef);
    }

    function payout(address account, uint256 amount, bytes32 bankRef) external onlyRole(BANK_ROLE) {
        _useRef(account, amount, bankRef);
        _burn(account, amount);
        emit FundsPaidOut(account, amount, bankRef);
    }

    /// @dev One reference per bank instruction, shared by lock and payout, so a resent
    /// instruction can never mint or burn twice.
    function _useRef(address account, uint256 amount, bytes32 bankRef) private {
        if (account == address(0) || amount == 0 || bankRef == bytes32(0)) revert InvalidInput();
        if (bankRefUsed[bankRef]) revert RefAlreadyUsed();
        bankRefUsed[bankRef] = true;
    }

    function _update(address from, address to, uint256 value) internal override {
        bool userToUser = from != address(0) && to != address(0);
        if (userToUser && !hasRole(ESCROW_ROLE, from) && !hasRole(ESCROW_ROLE, to)) revert ClosedLoop();
        super._update(from, to, value);
    }
}
