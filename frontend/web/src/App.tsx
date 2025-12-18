import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface TaskData {
  id: number;
  title: string;
  description: string;
  creator: string;
  timestamp: number;
  encryptedValueHandle: string;
  publicValue1: number;
  publicValue2: number;
  isVerified: boolean;
  decryptedValue?: number;
  category: string;
  skillTags: string[];
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [tasks, setTasks] = useState<TaskData[]>([]);
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [creatingTask, setCreatingTask] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newTaskData, setNewTaskData] = useState({ title: "", description: "", value: "", category: "web3", skill: "" });
  const [selectedTask, setSelectedTask] = useState<TaskData | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [userHistory, setUserHistory] = useState<string[]>([]);
  const [stats, setStats] = useState({ totalTasks: 0, verifiedTasks: 0, avgValue: 0 });
  const [chartData, setChartData] = useState<number[]>([0, 0, 0, 0, 0]);

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) {
        return;
      }
      
      if (isInitialized) {
        return;
      }
      
      if (fhevmInitializing) {
        return;
      }
      
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setTasks([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const tasksList: TaskData[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          tasksList.push({
            id: parseInt(businessId.replace('task-', '')) || Date.now(),
            title: businessData.name,
            description: businessData.description,
            creator: businessData.creator,
            timestamp: Number(businessData.timestamp),
            encryptedValueHandle: businessId,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0,
            category: ["web3", "design", "dev", "marketing", "writing"][Math.floor(Math.random() * 5)],
            skillTags: ["solidity", "react", "fhe", "ui/ux", "content"][Math.floor(Math.random() * 5)].split(",")
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      
      setTasks(tasksList);
      updateStats(tasksList);
      updateChartData(tasksList);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setTasks([]);
    }
  };

  const updateStats = (tasksList: TaskData[]) => {
    const total = tasksList.length;
    const verified = tasksList.filter(t => t.isVerified).length;
    const avg = tasksList.length > 0 
      ? tasksList.reduce((sum, t) => sum + t.publicValue1, 0) / tasksList.length 
      : 0;
    
    setStats({ totalTasks: total, verifiedTasks: verified, avgValue: avg });
  };

  const updateChartData = (tasksList: TaskData[]) => {
    const categories = ["web3", "design", "dev", "marketing", "writing"];
    const data = categories.map(cat => 
      tasksList.filter(t => t.category === cat).length
    );
    setChartData(data);
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Please connect your wallet" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowTaskModal(true);
  };

  const createTask = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingTask(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating task with FHE" });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract");
      
      const value = parseInt(newTaskData.value) || 0;
      const businessId = `task-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, value);
      
      const tx = await contract.createBusinessData(
        businessId,
        newTaskData.title,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        Math.floor(Math.random() * 100),
        0,
        newTaskData.description
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for transaction" });
      await tx.wait();
      
      addUserHistory(`Created task: ${newTaskData.title}`);
      setTransactionStatus({ visible: true, status: "success", message: "Task created" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowTaskModal(false);
      setNewTaskData({ title: "", description: "", value: "", category: "web3", skill: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed";
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingTask(false); 
    }
  };

  const handleDecryptClick = async (task: TaskData) => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setIsDecrypting(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Decrypting with FHE" });
    
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return;
      
      const businessData = await contractRead.getBusinessData(task.encryptedValueHandle);
      if (businessData.isVerified) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        updateTaskAfterDecryption(task.id, Number(businessData.decryptedValue));
        addUserHistory(`Decrypted task: ${task.title}`);
        return;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(task.encryptedValueHandle);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(task.encryptedValueHandle, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying on-chain" });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      updateTaskAfterDecryption(task.id, Number(clearValue));
      addUserHistory(`Decrypted task: ${task.title} - Value: ${clearValue}`);
      
      setTransactionStatus({ visible: true, status: "success", message: "Decryption successful" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data is verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        await loadData();
        return;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const updateTaskAfterDecryption = (taskId: number, decryptedValue: number) => {
    setTasks(prev => prev.map(task => 
      task.id === taskId 
        ? { ...task, decryptedValue, isVerified: true }
        : task
    ));
  };

  const addUserHistory = (action: string) => {
    setUserHistory(prev => [
      `${new Date().toLocaleTimeString()} - ${action}`,
      ...prev.slice(0, 9)
    ]);
  };

  const handleCheckAvailability = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      const isAvailable = await contract.isAvailable();
      if (isAvailable) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Contract is available" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
    } catch (e) {
      console.error('Check availability failed:', e);
    }
  };

  const filteredTasks = tasks.filter(task => {
    const matchesSearch = task.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                         task.description.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = selectedCategory === "all" || task.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading Silent Matcher...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>Silent Task Matcher</h1>
          <p>FHE-Powered Privacy Matching</p>
        </div>
        
        <div className="header-actions">
          <button onClick={handleCheckAvailability} className="check-btn">
            Check Contract
          </button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
          >
            + New Task
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>

      <div className="main-content">
        <div className="stats-section">
          <div className="stat-card">
            <h3>Total Tasks</h3>
            <div className="stat-value">{stats.totalTasks}</div>
            <div className="stat-label">FHE Encrypted</div>
          </div>
          <div className="stat-card">
            <h3>Verified Tasks</h3>
            <div className="stat-value">{stats.verifiedTasks}</div>
            <div className="stat-label">On-chain Verified</div>
          </div>
          <div className="stat-card">
            <h3>Avg Value</h3>
            <div className="stat-value">{stats.avgValue.toFixed(1)}</div>
            <div className="stat-label">FHE Protected</div>
          </div>
        </div>

        <div className="content-split">
          <div className="left-panel">
            <div className="search-section">
              <input
                type="text"
                placeholder="Search tasks..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="search-input"
              />
              <select 
                value={selectedCategory} 
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="category-select"
              >
                <option value="all">All Categories</option>
                <option value="web3">Web3</option>
                <option value="design">Design</option>
                <option value="dev">Development</option>
                <option value="marketing">Marketing</option>
                <option value="writing">Writing</option>
              </select>
            </div>

            <div className="tasks-list">
              <h2>Available Tasks</h2>
              {filteredTasks.length === 0 ? (
                <div className="no-tasks">
                  <p>No tasks found</p>
                  <button 
                    className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                    onClick={handleCreateClick}
                  >
                    Create First Task
                  </button>
                </div>
              ) : filteredTasks.map((task) => (
                <div 
                  className={`task-item ${task.isVerified ? "verified" : ""}`} 
                  key={task.id}
                  onClick={() => setSelectedTask(task)}
                >
                  <div className="task-header">
                    <span className="task-category">{task.category}</span>
                    <span className={`task-status ${task.isVerified ? "verified" : "encrypted"}`}>
                      {task.isVerified ? "✅ Verified" : "🔐 Encrypted"}
                    </span>
                  </div>
                  <div className="task-title">{task.title}</div>
                  <div className="task-description">{task.description}</div>
                  <div className="task-footer">
                    <span>Value: {task.isVerified && task.decryptedValue ? task.decryptedValue : "🔒 Encrypted"}</span>
                    <span>Skills: {task.skillTags.join(", ")}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="right-panel">
            <div className="history-section">
              <h3>Recent Activity</h3>
              <div className="history-list">
                {userHistory.length === 0 ? (
                  <p>No activity yet</p>
                ) : userHistory.map((item, index) => (
                  <div key={index} className="history-item">
                    {item}
                  </div>
                ))}
              </div>
            </div>

            <div className="chart-section">
              <h3>Task Distribution</h3>
              <div className="chart-container">
                {chartData.map((value, index) => (
                  <div key={index} className="chart-bar">
                    <div 
                      className="bar-fill" 
                      style={{ height: `${value * 20}px` }}
                    >
                      <span className="bar-value">{value}</span>
                    </div>
                    <div className="bar-label">{["Web3", "Design", "Dev", "Marketing", "Writing"][index]}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="fhe-info">
              <h3>FHE Process</h3>
              <div className="process-step">
                <div className="step-number">1</div>
                <div className="step-content">Data Encrypted Locally</div>
              </div>
              <div className="process-step">
                <div className="step-number">2</div>
                <div className="step-content">Stored On-chain</div>
              </div>
              <div className="process-step">
                <div className="step-number">3</div>
                <div className="step-content">Offline Computation</div>
              </div>
              <div className="process-step">
                <div className="step-number">4</div>
                <div className="step-content">On-chain Verification</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {showTaskModal && (
        <div className="modal-overlay">
          <div className="create-task-modal">
            <div className="modal-header">
              <h2>Create New Task</h2>
              <button onClick={() => setShowTaskModal(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="fhe-notice">
                <strong>FHE 🔐 Encryption</strong>
                <p>Task value will be encrypted with FHE</p>
              </div>
              
              <div className="form-group">
                <label>Task Title *</label>
                <input 
                  type="text" 
                  value={newTaskData.title} 
                  onChange={(e) => setNewTaskData({...newTaskData, title: e.target.value})} 
                  placeholder="Enter task title" 
                />
              </div>
              
              <div className="form-group">
                <label>Description *</label>
                <textarea 
                  value={newTaskData.description} 
                  onChange={(e) => setNewTaskData({...newTaskData, description: e.target.value})} 
                  placeholder="Enter task description" 
                />
              </div>
              
              <div className="form-group">
                <label>Value (Integer only) *</label>
                <input 
                  type="number" 
                  value={newTaskData.value} 
                  onChange={(e) => setNewTaskData({...newTaskData, value: e.target.value})} 
                  placeholder="Enter task value" 
                />
                <div className="data-type-label">FHE Encrypted Integer</div>
              </div>
              
              <div className="form-group">
                <label>Category</label>
                <select 
                  value={newTaskData.category} 
                  onChange={(e) => setNewTaskData({...newTaskData, category: e.target.value})}
                >
                  <option value="web3">Web3</option>
                  <option value="design">Design</option>
                  <option value="dev">Development</option>
                  <option value="marketing">Marketing</option>
                  <option value="writing">Writing</option>
                </select>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowTaskModal(false)} className="cancel-btn">Cancel</button>
              <button 
                onClick={createTask} 
                disabled={creatingTask || isEncrypting || !newTaskData.title || !newTaskData.description || !newTaskData.value} 
                className="submit-btn"
              >
                {creatingTask || isEncrypting ? "Encrypting..." : "Create Task"}
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedTask && (
        <div className="modal-overlay">
          <div className="task-detail-modal">
            <div className="modal-header">
              <h2>Task Details</h2>
              <button onClick={() => setSelectedTask(null)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="task-info">
                <div className="info-item">
                  <span>Title:</span>
                  <strong>{selectedTask.title}</strong>
                </div>
                <div className="info-item">
                  <span>Creator:</span>
                  <strong>{selectedTask.creator.substring(0, 6)}...{selectedTask.creator.substring(38)}</strong>
                </div>
                <div className="info-item">
                  <span>Category:</span>
                  <strong>{selectedTask.category}</strong>
                </div>
                <div className="info-item">
                  <span>Date:</span>
                  <strong>{new Date(selectedTask.timestamp * 1000).toLocaleDateString()}</strong>
                </div>
                <div className="info-item">
                  <span>Public Value:</span>
                  <strong>{selectedTask.publicValue1}</strong>
                </div>
              </div>
              
              <div className="data-section">
                <h3>Encrypted Value</h3>
                <div className="data-row">
                  <div className="data-label">Task Value:</div>
                  <div className="data-value">
                    {selectedTask.isVerified && selectedTask.decryptedValue ? 
                      `${selectedTask.decryptedValue} (Verified)` : 
                      "🔒 FHE Encrypted"
                    }
                  </div>
                  {!isConnected ? (
                    <button className="decrypt-btn disabled">Connect to Decrypt</button>
                  ) : !isInitialized ? (
                    <button className="decrypt-btn disabled">Initializing...</button>
                  ) : (
                    <button 
                      className={`decrypt-btn ${selectedTask.isVerified ? 'verified' : ''}`}
                      onClick={() => handleDecryptClick(selectedTask)} 
                      disabled={isDecrypting}
                    >
                      {isDecrypting ? "Decrypting..." : selectedTask.isVerified ? "✅ Verified" : "🔓 Decrypt"}
                    </button>
                  )}
                </div>
                
                <div className="description-section">
                  <h4>Description</h4>
                  <p>{selectedTask.description}</p>
                </div>
                
                <div className="skills-section">
                  <h4>Required Skills</h4>
                  <div className="skill-tags">
                    {selectedTask.skillTags.map((skill, index) => (
                      <span key={index} className="skill-tag">{skill}</span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setSelectedTask(null)} className="close-btn">Close</button>
              {!selectedTask.isVerified && isConnected && isInitialized && (
                <button 
                  onClick={() => handleDecryptClick(selectedTask)} 
                  disabled={isDecrypting}
                  className="verify-btn"
                >
                  {isDecrypting ? "Verifying..." : "Verify on-chain"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;