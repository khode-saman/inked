// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

/// @title Inked 2026
/// @notice One keepsake per wallet: its 2026 on Ink, drawn fully on-chain.
/// @dev Stats are signed by the site's server, so nobody can mint a rank they don't have.
contract Inked2026 is ERC721, Ownable, EIP712 {
    using Strings for uint256;

    struct Stats {
        uint256 levels; // 52 weeks, 4 bits each, week 0 in the lowest bits
        uint256[5] calendar; // 365 days, 3 bits each (0-4), 85 days to a word
        uint64 txs;
        uint64 since; // unix time of the wallet's first transaction on Ink
        uint16 activeDays;
        uint16 streak; // most active days in a row
        uint8 activeWeeks;
        uint32 rank;
        uint32 total;
    }

    bytes32 private constant TYPEHASH =
        keccak256(
            "Blot(address wallet,uint256 levels,uint256[5] calendar,uint64 txs,uint64 since,uint16 activeDays,uint16 streak,uint8 activeWeeks,uint32 rank,uint32 total)"
        );

    address public signer;
    uint256 public price;
    uint256 public totalSupply;

    mapping(address => uint256) public tokenOf; // 0 = not minted
    mapping(uint256 => Stats) public statsOf;

    event SignerChanged(address signer);
    event PriceChanged(uint256 price);

    error AlreadyMinted();
    error WrongPrice();
    error BadSignature();
    error BadStats();
    error ZeroAddress();
    error WithdrawFailed();

    constructor(address signer_) ERC721("Inked 2026", "INKED26") Ownable(msg.sender) EIP712("Inked 2026", "1") {
        if (signer_ == address(0)) revert ZeroAddress();
        signer = signer_;
        emit SignerChanged(signer_);
    }

    function mint(Stats calldata s, bytes calldata signature) external payable returns (uint256 id) {
        if (tokenOf[msg.sender] != 0) revert AlreadyMinted();
        if (msg.value != price) revert WrongPrice();
        if (s.rank == 0 || s.rank > s.total) revert BadStats();
        (address who, ECDSA.RecoverError err,) = ECDSA.tryRecover(_digest(msg.sender, s), signature);
        if (err != ECDSA.RecoverError.NoError || who != signer) revert BadSignature();

        id = ++totalSupply;
        tokenOf[msg.sender] = id;
        statsOf[id] = s;
        _mint(msg.sender, id);
    }

    function _digest(address wallet, Stats calldata s) private view returns (bytes32) {
        // Every field is static, so two encodings joined together equal one long abi.encode.
        return _hashTypedDataV4(
            keccak256(
                bytes.concat(
                    abi.encode(TYPEHASH, wallet, s.levels, keccak256(abi.encodePacked(s.calendar)), s.txs, s.since),
                    abi.encode(s.activeDays, s.streak, s.activeWeeks, s.rank, s.total)
                )
            )
        );
    }

    // ---------------------------------------------------------------- owner

    function setSigner(address signer_) external onlyOwner {
        if (signer_ == address(0)) revert ZeroAddress();
        signer = signer_;
        emit SignerChanged(signer_);
    }

    function setPrice(uint256 price_) external onlyOwner {
        price = price_;
        emit PriceChanged(price_);
    }

    function withdraw(address payable to) external onlyOwner {
        if (to == address(0)) revert ZeroAddress();
        (bool ok,) = to.call{value: address(this).balance}("");
        if (!ok) revert WithdrawFailed();
    }

    // -------------------------------------------------------------- drawing

    function tokenURI(uint256 id) public view override returns (string memory) {
        _requireOwned(id);
        Stats memory s = statsOf[id];
        (string memory tier,) = tierOf(s.rank, s.total);
        bytes memory json = abi.encodePacked(
            '{"name":"Inked 2026 #', id.toString(),
            '","description":"One wallet\'s 2026 on Ink, drawn on-chain. Each arm of the blot is a week and each dot below it is a day. The darker the card, the higher the wallet ranks by transactions sent.","image":"data:image/svg+xml;base64,',
            Base64.encode(bytes(image(s))),
            '","attributes":', _attributes(s, tier), "}"
        );
        return string.concat("data:application/json;base64,", Base64.encode(json));
    }

    function _attributes(Stats memory s, string memory tier) private pure returns (bytes memory) {
        return abi.encodePacked(
            '[{"trait_type":"Depth","value":"', tier, '"}',
            _number("Rank", s.rank),
            _number("Transactions", s.txs),
            _number("Active days", s.activeDays),
            _number("Longest streak", s.streak),
            _number("Active weeks", s.activeWeeks),
            ',{"display_type":"date","trait_type":"First time on Ink","value":', uint256(s.since).toString(), "}]"
        );
    }

    function _number(string memory name_, uint256 value) private pure returns (bytes memory) {
        return abi.encodePacked(
            ',{"display_type":"number","trait_type":"', name_, '","value":', value.toString(), "}"
        );
    }

    /// @notice Share of wallets at or above this rank, in tenths of a percent, rounded up.
    function topTenths(uint256 rank, uint256 total) public pure returns (uint256) {
        return (rank * 1000 + total - 1) / total;
    }

    function tierOf(uint256 rank, uint256 total) public pure returns (string memory name_, string memory color) {
        uint256 t = topTenths(rank, total);
        if (t <= 10) return ("Abyss", "#160F1F");
        if (t <= 50) return ("Midnight", "#3A1C8C");
        if (t <= 200) return ("Deep", "#5B2BD0");
        if (t <= 500) return ("Tide", "#7132F5");
        return ("Shallows", "#9A78F8");
    }

    function image(Stats memory s) public pure returns (string memory) {
        (string memory tier, string memory color) = tierOf(s.rank, s.total);
        // The palest card takes dark text.
        string memory text = topTenths(s.rank, s.total) > 500 ? "#160F1F" : "#F4F3F9";
        return string(abi.encodePacked(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><rect width="1000" height="1000" fill="', color,
            '"/><g transform="translate(500 335) scale(.88)">',
            blot(s.levels, "#F4F3F9"),
            '</g><g font-family="Plus Jakarta Sans,Arial,sans-serif" text-anchor="middle" font-weight="700">',
            _badge(s, color),
            _caption(s, tier, text),
            "</g>",
            _calendar(s.calendar, text),
            "</svg>"
        ));
    }

    function _badge(Stats memory s, string memory color) private pure returns (bytes memory) {
        uint256 t = topTenths(s.rank, s.total);
        if (t > 500) color = "#160F1F";
        return abi.encodePacked(
            '<g fill="', color, '"><text x="500" y="303" font-size="30">Top</text><text x="500" y="357" font-size="54" font-weight="800">',
            (t / 10).toString(), ".", (t % 10).toString(),
            '%</text><text x="500" y="391" font-size="24">on Ink</text></g>'
        );
    }

    function _caption(Stats memory s, string memory tier, string memory text) private pure returns (bytes memory) {
        return abi.encodePacked(
            '<g fill="', text, '"><text x="500" y="738" font-size="84" font-weight="800">', tier,
            '</text><text x="500" y="790" font-size="30">',
            _commas(s.txs), s.txs == 1 ? " transaction, " : " transactions, ",
            uint256(s.activeDays).toString(), s.activeDays == 1 ? " active day" : " active days",
            '</text><text x="500" y="974" font-size="24">Inked 2026</text></g>'
        );
    }

    /// @dev One dot per day, a column per week, Monday on top. Dots of one size share a path.
    function _calendar(uint256[5] memory days_, string memory color) private pure returns (bytes memory) {
        bytes[5] memory paths;
        for (uint256 i; i < 365; ++i) {
            uint256 shade = (days_[i / 85] >> ((i % 85) * 3)) & 7;
            if (shade > 4) shade = 4;
            uint256 at = i + 3; // 1 January 2026 is a Thursday
            paths[shade] = abi.encodePacked(
                paths[shade], "M", (110 + (at / 7) * 15).toString(), " ", (830 + (at % 7) * 15).toString(), "h0"
            );
        }
        return abi.encodePacked(
            '<g stroke="', color, '" stroke-linecap="round" fill="none"><path opacity=".35" stroke-width="4" d="', paths[0],
            '"/><path stroke-width="8" d="', paths[1],
            '"/><path stroke-width="10" d="', paths[2],
            '"/><path stroke-width="12" d="', paths[3],
            '"/><path stroke-width="14" d="', paths[4], '"/></g>'
        );
    }

    function _commas(uint256 n) private pure returns (string memory) {
        if (n < 1000) return n.toString();
        uint256 rest = n % 1000;
        return string.concat(_commas(n / 1000), ",", rest < 100 ? "0" : "", rest < 10 ? "0" : "", rest.toString());
    }

    /// @dev Arms and core melt together through a blur + threshold filter; drops sit outside it.
    function blot(uint256 levels, string memory color) public pure returns (string memory) {
        bytes memory arms;
        bytes memory drops;
        for (uint256 i; i < 52; ++i) {
            uint256 l = (levels >> (i * 4)) & 15;
            if (l == 0) continue;
            uint256 len = 120 + l * 12;
            bytes memory rot = _rotation(i);
            arms = abi.encodePacked(arms, '<path d="M0-90V-', len.toString(), '" transform="rotate(', rot, ')"/>');
            if (l > 6) {
                drops = abi.encodePacked(
                    drops, '<circle cy="-', (len + 26 + (i % 3) * 9).toString(), '" r="', (l / 2).toString(),
                    '" transform="rotate(', rot, ')"/>'
                );
            }
        }
        return string(abi.encodePacked(
            '<filter id="g" x="-400" y="-400" width="800" height="800" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="9"/><feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 22 -9"/></filter><g fill="',
            color, '" stroke="', color,
            '" stroke-width="19" stroke-linecap="round"><g filter="url(#g)"><circle r="104"/>',
            arms, '</g><g stroke="none">', drops, "</g></g>"
        ));
    }

    /// @dev i * 360 / 52 degrees, to three decimals.
    function _rotation(uint256 i) private pure returns (bytes memory) {
        uint256 m = (i * 360000) / 52;
        uint256 f = m % 1000;
        return abi.encodePacked((m / 1000).toString(), ".", f < 100 ? "0" : "", f < 10 ? "0" : "", f.toString());
    }
}
