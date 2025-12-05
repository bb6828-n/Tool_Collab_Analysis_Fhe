pragma solidity ^0.8.24;

import { FHE, euint32, ebool } from "@fhevm/solidity/lib/FHE.sol";
import { SepoliaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";


contract ToolCollabAnalysisFhe is SepoliaConfig {
    using FHE for euint32;
    using FHE for ebool;

    address public owner;
    mapping(address => bool) public isProvider;
    bool public paused;
    uint256 public cooldownSeconds;
    mapping(address => uint256) public lastSubmissionTime;
    mapping(address => uint256) public lastDecryptionRequestTime;

    struct Batch {
        bool isOpen;
        uint256 dataCount;
    }
    mapping(uint256 => Batch) public batches;
    uint256 public currentBatchId;
    uint256 public totalDataPoints;

    struct DecryptionContext {
        uint256 batchId;
        bytes32 stateHash;
        bool processed;
    }
    mapping(uint256 => DecryptionContext) public decryptionContexts;

    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);
    event ProviderAdded(address indexed provider);
    event ProviderRemoved(address indexed provider);
    event Paused(address account);
    event Unpaused(address account);
    event CooldownSecondsSet(uint256 oldCooldownSeconds, uint256 newCooldownSeconds);
    event BatchOpened(uint256 indexed batchId);
    event BatchClosed(uint256 indexed batchId, uint256 totalDataPointsInBatch);
    event DataSubmitted(address indexed provider, uint256 indexed batchId, uint256 encryptedValue);
    event DecryptionRequested(uint256 indexed requestId, uint256 indexed batchId, bytes32 stateHash);
    event DecryptionCompleted(uint256 indexed requestId, uint256 indexed batchId, uint256 sum);

    error NotOwner();
    error NotProvider();
    error PausedError();
    error CooldownActive();
    error BatchClosedOrNonExistent();
    error InvalidBatchId();
    error ReplayAttempt();
    error StateMismatch();
    error DecryptionFailed();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyProvider() {
        if (!isProvider[msg.sender]) revert NotProvider();
        _;
    }

    modifier whenNotPaused() {
        if (paused) revert PausedError();
        _;
    }

    constructor() {
        owner = msg.sender;
        isProvider[owner] = true;
        currentBatchId = 1; // Start with batch 1
        cooldownSeconds = 30; // Default cooldown
        _initIfNeeded();
    }

    function _initIfNeeded() internal {
        if (!FHE.isInitialized()) {
            FHE.initialize();
        }
    }

    function _hashCiphertexts(bytes32[] memory cts) internal pure returns (bytes32) {
        return keccak256(abi.encode(cts, address(this)));
    }

    function transferOwnership(address newOwner) external onlyOwner {
        require(newOwner != address(0), "New owner is zero address");
        emit OwnershipTransferred(owner, newOwner);
        owner = newOwner;
    }

    function addProvider(address provider) external onlyOwner {
        if (!isProvider[provider]) {
            isProvider[provider] = true;
            emit ProviderAdded(provider);
        }
    }

    function removeProvider(address provider) external onlyOwner {
        if (isProvider[provider]) {
            isProvider[provider] = false;
            emit ProviderRemoved(provider);
        }
    }

    function pause() external onlyOwner whenNotPaused {
        paused = true;
        emit Paused(msg.sender);
    }

    function unpause() external onlyOwner {
        paused = false;
        emit Unpaused(msg.sender);
    }

    function setCooldownSeconds(uint256 newCooldownSeconds) external onlyOwner {
        require(newCooldownSeconds > 0, "Cooldown must be positive");
        uint256 oldCooldownSeconds = cooldownSeconds;
        cooldownSeconds = newCooldownSeconds;
        emit CooldownSecondsSet(oldCooldownSeconds, newCooldownSeconds);
    }

    function openBatch() external onlyOwner whenNotPaused {
        // Ensure previous batch is closed if it exists and was open
        if (currentBatchId > 0 && batches[currentBatchId].isOpen) {
            closeBatch();
        }
        currentBatchId++;
        batches[currentBatchId].isOpen = true;
        batches[currentBatchId].dataCount = 0;
        emit BatchOpened(currentBatchId);
    }

    function closeBatch() public onlyOwner whenNotPaused {
        if (!batches[currentBatchId].isOpen) revert BatchClosedOrNonExistent();
        batches[currentBatchId].isOpen = false;
        emit BatchClosed(currentBatchId, batches[currentBatchId].dataCount);
    }

    function submitEncryptedData(euint32 encryptedValue) external onlyProvider whenNotPaused {
        if (block.timestamp < lastSubmissionTime[msg.sender] + cooldownSeconds) {
            revert CooldownActive();
        }
        if (!batches[currentBatchId].isOpen) revert BatchClosedOrNonExistent();

        lastSubmissionTime[msg.sender] = block.timestamp;
        totalDataPoints++;
        batches[currentBatchId].dataCount++;

        // Store encrypted data. For this example, we don't store individual points
        // but aggregate them. A real system might store them or use a different aggregation.
        // This contract will sum them up.
        // The actual storage of 'encryptedValue' is not shown here for simplicity,
        // but would be needed if individual data points were used later.
        // For this example, we'll assume the sum is accumulated.
        // The event emits a representation of the encrypted value.
        emit DataSubmitted(msg.sender, currentBatchId, encryptedValue.toBytes32());
    }

    function requestBatchSumDecryption(uint256 batchId) external onlyProvider whenNotPaused {
        if (batchId == 0 || batchId > currentBatchId || !batches[batchId].isOpen) {
            revert InvalidBatchId();
        }
        if (block.timestamp < lastDecryptionRequestTime[msg.sender] + cooldownSeconds) {
            revert CooldownActive();
        }

        lastDecryptionRequestTime[msg.sender] = block.timestamp;

        // For this example, the "ciphertexts" to decrypt is just the sum of the batch.
        // A real application would have a more complex aggregation or selection.
        // We need to "prepare" this sum. Since we don't store individual points,
        // this step is simplified. Assume `batchSum` is the euint32 representing the sum.
        // In a real scenario, you'd iterate through stored encrypted data for the batch
        // and sum them up using FHE.add.
        euint32 batchSum; // This would be the result of summing all encrypted data in the batch

        // For demonstration, let's assume we have a way to get this sum.
        // If no data, batchSum would be FHE.asEuint32(0).
        // If data exists, it would be the FHE sum.
        // Example: batchSum = FHE.asEuint32(0);
        // for (uint i = 0; i < batches[batchId].dataCount; i++) {
        //    batchSum = batchSum.add(storedEncryptedData[batchId][i]);
        // }


        // 1. Prepare Ciphertexts
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = batchSum.toBytes32(); // Convert the euint32 sum to bytes32 for the array

        // 2. Compute State Hash
        bytes32 stateHash = _hashCiphertexts(cts);

        // 3. Request Decryption
        uint256 requestId = FHE.requestDecryption(cts, this.myCallback.selector);

        // 4. Store Context
        decryptionContexts[requestId] = DecryptionContext({
            batchId: batchId,
            stateHash: stateHash,
            processed: false
        });

        emit DecryptionRequested(requestId, batchId, stateHash);
    }

    function myCallback(uint256 requestId, bytes memory cleartexts, bytes memory proof) public {
        // a. Replay Guard
        if (decryptionContexts[requestId].processed) {
            revert ReplayAttempt();
        }

        // b. State Verification
        // Rebuild cts array in the exact same order as in requestBatchSumDecryption
        // For this example, it's just one element: the sum of the batch.
        // We need to get the *current* encrypted sum for that batch.
        euint32 currentBatchSum; // This would be the current FHE sum for decryptionContexts[requestId].batchId
        // Example: currentBatchSum = FHE.asEuint32(0);
        // for (uint i = 0; i < batches[decryptionContexts[requestId].batchId].dataCount; i++) {
        //    currentBatchSum = currentBatchSum.add(storedEncryptedData[decryptionContexts[requestId].batchId][i]);
        // }

        bytes32[] memory currentCts = new bytes32[](1);
        currentCts[0] = currentBatchSum.toBytes32();
        bytes32 currentHash = _hashCiphertexts(currentCts);

        if (currentHash != decryptionContexts[requestId].stateHash) {
            revert StateMismatch();
        }

        // c. Proof Verification
        if (!FHE.checkSignatures(requestId, cleartexts, proof)) {
            revert DecryptionFailed();
        }

        // d. Decode & Finalize
        // The cleartexts array should have one element, corresponding to our single cts element
        uint256 sum = abi.decode(cleartexts, (uint256));

        decryptionContexts[requestId].processed = true;
        emit DecryptionCompleted(requestId, decryptionContexts[requestId].batchId, sum);
        // Further actions with the sum can be taken here
    }
}