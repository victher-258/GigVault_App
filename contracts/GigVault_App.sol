pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract SilentTaskMatcher is ZamaEthereumConfig {
    
    // Define the structure for task data
    struct TaskData {
        string title;                    
        euint32 encryptedSkillMatch;        
        uint256 publicBudget;          
        uint256 publicDuration;          
        string description;            
        address creator;               
        uint256 timestamp;             
        uint32 decryptedMatchScore; 
        bool isVerified; 
    }
    
    // Mapping to store task data by task ID
    mapping(string => TaskData) public taskData;
    
    // Array to store all task IDs
    string[] public taskIds;
    
    // Events for task creation and verification
    event TaskCreated(string indexed taskId, address indexed creator);
    event VerificationCompleted(string indexed taskId, uint32 matchScore);
    
    constructor() ZamaEthereumConfig() {
        // Constructor to initialize the contract
    }
    
    // Function to create a new task
    function createTask(
        string calldata taskId,
        string calldata title,
        externalEuint32 encryptedSkillMatch,
        bytes calldata inputProof,
        uint256 publicBudget,
        uint256 publicDuration,
        string calldata description
    ) external {
        // Check if the task ID already exists
        require(bytes(taskData[taskId].title).length == 0, "Task already exists");
        
        // Validate the encrypted input
        require(FHE.isInitialized(FHE.fromExternal(encryptedSkillMatch, inputProof)), "Invalid encrypted input");
        
        // Store the task data
        taskData[taskId] = TaskData({
            title: title,
            encryptedSkillMatch: FHE.fromExternal(encryptedSkillMatch, inputProof),
            publicBudget: publicBudget,
            publicDuration: publicDuration,
            description: description,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedMatchScore: 0,
            isVerified: false
        });
        
        // Allow this contract to use the encrypted value
        FHE.allowThis(taskData[taskId].encryptedSkillMatch);
        
        // Make the encrypted value publicly decryptable
        FHE.makePubliclyDecryptable(taskData[taskId].encryptedSkillMatch);
        
        // Add the task ID to the array
        taskIds.push(taskId);
        
        // Emit the TaskCreated event
        emit TaskCreated(taskId, msg.sender);
    }
    
    // Function to verify the decryption of the skill match score
    function verifyDecryption(
        string calldata taskId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        // Check if the task exists
        require(bytes(taskData[taskId].title).length > 0, "Task does not exist");
        // Check if the task is already verified
        require(!taskData[taskId].isVerified, "Task already verified");
        
        // Create an array to store the ciphertext
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(taskData[taskId].encryptedSkillMatch);
        
        // Verify the decryption proof
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        // Decode the clear value
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        // Update the task data
        taskData[taskId].decryptedMatchScore = decodedValue;
        taskData[taskId].isVerified = true;
        
        // Emit the VerificationCompleted event
        emit VerificationCompleted(taskId, decodedValue);
    }
    
    // Function to get the encrypted skill match value for a task
    function getEncryptedSkillMatch(string calldata taskId) external view returns (euint32) {
        // Check if the task exists
        require(bytes(taskData[taskId].title).length > 0, "Task does not exist");
        return taskData[taskId].encryptedSkillMatch;
    }
    
    // Function to get the task data
    function getTaskData(string calldata taskId) external view returns (
        string memory title,
        uint256 publicBudget,
        uint256 publicDuration,
        string memory description,
        address creator,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedMatchScore
    ) {
        // Check if the task exists
        require(bytes(taskData[taskId].title).length > 0, "Task does not exist");
        TaskData storage data = taskData[taskId];
        
        return (
            data.title,
            data.publicBudget,
            data.publicDuration,
            data.description,
            data.creator,
            data.timestamp,
            data.isVerified,
            data.decryptedMatchScore
        );
    }
    
    // Function to get all task IDs
    function getAllTaskIds() external view returns (string[] memory) {
        return taskIds;
    }
    
    // Function to check if the contract is available
    function isAvailable() public pure returns (bool) {
        return true;
    }
}