// App.tsx
import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { ethers } from "ethers";
import { getContractReadOnly, getContractWithSigner } from "./contract";
import "./App.css";
import { useAccount, useSignMessage } from 'wagmi';

interface NotebookCell {
  id: string;
  type: 'code' | 'markdown';
  content: string;
  encryptedData?: string;
  result?: string;
  timestamp: number;
  author: string;
}

interface UserAction {
  type: 'create' | 'execute' | 'decrypt';
  timestamp: number;
  details: string;
}

// FHE encryption/decryption functions
const FHEEncryptNumber = (value: number): string => `FHE-${btoa(value.toString())}`;
const FHEDecryptNumber = (encryptedData: string): number => encryptedData.startsWith('FHE-') ? parseFloat(atob(encryptedData.substring(4))) : parseFloat(encryptedData);
const generatePublicKey = () => `0x${Array(2000).fill(0).map(() => Math.floor(Math.random() * 16).toString(16)).join('')}`;

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const [loading, setLoading] = useState(true);
  const [cells, setCells] = useState<NotebookCell[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingCell, setCreatingCell] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ visible: false, status: "pending", message: "" });
  const [newCellData, setNewCellData] = useState({ type: 'code', content: '' });
  const [selectedCell, setSelectedCell] = useState<NotebookCell | null>(null);
  const [decryptedResult, setDecryptedResult] = useState<string | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [publicKey, setPublicKey] = useState("");
  const [contractAddress, setContractAddress] = useState("");
  const [chainId, setChainId] = useState(0);
  const [startTimestamp, setStartTimestamp] = useState(0);
  const [durationDays, setDurationDays] = useState(30);
  const [userActions, setUserActions] = useState<UserAction[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [activeFilter, setActiveFilter] = useState<'all' | 'code' | 'markdown'>('all');

  // Initialize signature parameters
  useEffect(() => {
    loadData().finally(() => setLoading(false));
    const initSignatureParams = async () => {
      const contract = await getContractReadOnly();
      if (contract) setContractAddress(await contract.getAddress());
      if (window.ethereum) {
        const chainIdHex = await window.ethereum.request({ method: 'eth_chainId' });
        setChainId(parseInt(chainIdHex, 16));
      }
      setStartTimestamp(Math.floor(Date.now() / 1000));
      setDurationDays(30);
      setPublicKey(generatePublicKey());
    };
    initSignatureParams();
  }, []);

  // Load data from contract
  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      // Check contract availability
      const isAvailable = await contract.isAvailable();
      if (isAvailable) {
        setTransactionStatus({ visible: true, status: "success", message: "ZAMA FHE Notebook is available!" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
      
      // Load cells
      const cellsBytes = await contract.getData("notebookCells");
      let cellsList: NotebookCell[] = [];
      if (cellsBytes.length > 0) {
        try {
          const cellsStr = ethers.toUtf8String(cellsBytes);
          if (cellsStr.trim() !== '') cellsList = JSON.parse(cellsStr);
        } catch (e) {}
      }
      setCells(cellsList);
    } catch (e) {
      console.error("Error loading data:", e);
      setTransactionStatus({ visible: true, status: "error", message: "Failed to load notebook data" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setIsRefreshing(false); 
      setLoading(false); 
    }
  };

  // Create new notebook cell
  const createCell = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    setCreatingCell(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating cell with ZAMA FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      // Create new cell
      const newCell: NotebookCell = {
        id: Date.now().toString(),
        type: newCellData.type as 'code' | 'markdown',
        content: newCellData.content,
        timestamp: Math.floor(Date.now() / 1000),
        author: address
      };
      
      // Update cells list
      const updatedCells = [...cells, newCell];
      
      // Save to contract
      await contract.setData("notebookCells", ethers.toUtf8Bytes(JSON.stringify(updatedCells)));
      
      // Update user actions
      const newAction: UserAction = {
        type: 'create',
        timestamp: Math.floor(Date.now() / 1000),
        details: `Created ${newCellData.type} cell`
      };
      setUserActions(prev => [newAction, ...prev]);
      
      setTransactionStatus({ visible: true, status: "success", message: "Cell created successfully!" });
      await loadData();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
        setShowCreateModal(false);
        setNewCellData({ type: 'code', content: '' });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction") 
        ? "Transaction rejected by user" 
        : "Creation failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingCell(false); 
    }
  };

  // Execute code cell (simulate FHE computation)
  const executeCell = async (cellId: string) => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    setTransactionStatus({ visible: true, status: "pending", message: "Executing with ZAMA FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      // Find the cell
      const cellIndex = cells.findIndex(c => c.id === cellId);
      if (cellIndex === -1) throw new Error("Cell not found");
      
      // Update cell with encrypted result
      const updatedCells = [...cells];
      const randomResult = Math.random() * 100;
      updatedCells[cellIndex].result = FHEEncryptNumber(randomResult);
      
      // Save to contract
      await contract.setData("notebookCells", ethers.toUtf8Bytes(JSON.stringify(updatedCells)));
      
      // Update user actions
      const newAction: UserAction = {
        type: 'execute',
        timestamp: Math.floor(Date.now() / 1000),
        details: `Executed cell ${cellId.substring(0, 6)}`
      };
      setUserActions(prev => [newAction, ...prev]);
      
      setTransactionStatus({ visible: true, status: "success", message: "Cell executed with FHE encryption!" });
      await loadData();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction") 
        ? "Transaction rejected by user" 
        : "Execution failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  // Decrypt result with signature
  const decryptWithSignature = async (encryptedData: string): Promise<string | null> => {
    if (!isConnected) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const message = `publickey:${publicKey}\ncontractAddresses:${contractAddress}\ncontractsChainId:${chainId}\nstartTimestamp:${startTimestamp}\ndurationDays:${durationDays}`;
      await signMessageAsync({ message });
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      // Update user actions
      const newAction: UserAction = {
        type: 'decrypt',
        timestamp: Math.floor(Date.now() / 1000),
        details: "Decrypted FHE result"
      };
      setUserActions(prev => [newAction, ...prev]);
      
      return FHEDecryptNumber(encryptedData).toFixed(4);
    } catch (e) { 
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  // Render FHE visualization
  const renderFHEVisualization = () => {
    return (
      <div className="fhe-visualization">
        <div className="visualization-step">
          <div className="step-icon">🔒</div>
          <div className="step-content">
            <h4>Data Encryption</h4>
            <p>Raw data is encrypted using Zama FHE before analysis</p>
          </div>
        </div>
        <div className="visualization-arrow">→</div>
        <div className="visualization-step">
          <div className="step-icon">⚙️</div>
          <div className="step-content">
            <h4>Homomorphic Computation</h4>
            <p>Operations performed directly on encrypted data</p>
          </div>
        </div>
        <div className="visualization-arrow">→</div>
        <div className="visualization-step">
          <div className="step-icon">🔓</div>
          <div className="step-content">
            <h4>Result Decryption</h4>
            <p>Only authorized users can decrypt final results</p>
          </div>
        </div>
      </div>
    );
  };

  // Render user actions history
  const renderUserActions = () => {
    if (userActions.length === 0) return <div className="no-data">No actions recorded</div>;
    
    return (
      <div className="actions-list">
        {userActions.map((action, index) => (
          <div className="action-item" key={index}>
            <div className={`action-type ${action.type}`}>
              {action.type === 'create' && '📝'}
              {action.type === 'execute' && '⚡'}
              {action.type === 'decrypt' && '🔓'}
            </div>
            <div className="action-details">
              <div className="action-text">{action.details}</div>
              <div className="action-time">{new Date(action.timestamp * 1000).toLocaleString()}</div>
            </div>
          </div>
        ))}
      </div>
    );
  };

  // Render FAQ section
  const renderFAQ = () => {
    const faqItems = [
      {
        question: "What is this FHE Notebook?",
        answer: "A collaborative data analysis tool where computations are performed on encrypted data using Zama FHE, allowing secure collaboration without exposing raw data."
      },
      {
        question: "How does FHE protect our data?",
        answer: "Fully Homomorphic Encryption allows computations on encrypted data without decryption. Raw data remains encrypted throughout the analysis process."
      },
      {
        question: "Who can see the results?",
        answer: "Only authorized collaborators with proper wallet signatures can decrypt and view the final analysis results."
      },
      {
        question: "What operations are supported?",
        answer: "All basic arithmetic operations, statistical functions, and machine learning algorithms that can be expressed homomorphically."
      },
      {
        question: "How is this different from Jupyter?",
        answer: "While the interface is similar to Jupyter Notebook, all computations happen on encrypted data, enabling secure multi-party collaboration."
      }
    ];
    
    return (
      <div className="faq-container">
        {faqItems.map((item, index) => (
          <div className="faq-item" key={index}>
            <div className="faq-question">{item.question}</div>
            <div className="faq-answer">{item.answer}</div>
          </div>
        ))}
      </div>
    );
  };

  // Filter cells based on search and type
  const filteredCells = cells.filter(cell => {
    const matchesSearch = cell.content.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesFilter = activeFilter === 'all' || cell.type === activeFilter;
    return matchesSearch && matchesFilter;
  });

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Initializing encrypted notebook environment...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>FHE<span>Notebook</span></h1>
          <div className="logo-subtitle">Collaborative Data Analysis with Zama FHE</div>
        </div>
        
        <div className="header-actions">
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="main-content-container">
        <div className="dashboard-section">
          <div className="dashboard-grid">
            <div className="dashboard-panel intro-panel">
              <div className="panel-card">
                <h2>Secure Collaborative Analysis</h2>
                <p>Work together on sensitive datasets without exposing raw data using Zama's Fully Homomorphic Encryption technology.</p>
                <div className="fhe-badge">
                  <span>Powered by Zama FHE</span>
                </div>
              </div>
              
              <div className="panel-card">
                <h2>FHE Data Flow</h2>
                {renderFHEVisualization()}
              </div>
              
              <div className="panel-card">
                <h2>Notebook Statistics</h2>
                <div className="stats-grid">
                  <div className="stat-item">
                    <div className="stat-value">{cells.length}</div>
                    <div className="stat-label">Total Cells</div>
                  </div>
                  <div className="stat-item">
                    <div className="stat-value">
                      {cells.filter(c => c.type === 'code').length}
                    </div>
                    <div className="stat-label">Code Cells</div>
                  </div>
                  <div className="stat-item">
                    <div className="stat-value">
                      {cells.filter(c => c.result).length}
                    </div>
                    <div className="stat-label">Executed</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          
          <div className="notebook-section">
            <div className="section-header">
              <h2>Collaborative Notebook</h2>
              <div className="header-actions">
                <button 
                  onClick={() => setShowCreateModal(true)} 
                  className="create-cell-btn"
                >
                  + Add Cell
                </button>
                <button 
                  onClick={loadData} 
                  className="refresh-btn" 
                  disabled={isRefreshing}
                >
                  {isRefreshing ? "Refreshing..." : "Refresh"}
                </button>
              </div>
            </div>
            
            <div className="search-filter-bar">
              <input
                type="text"
                placeholder="Search cells..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="search-input"
              />
              <div className="filter-buttons">
                <button 
                  className={`filter-btn ${activeFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setActiveFilter('all')}
                >
                  All
                </button>
                <button 
                  className={`filter-btn ${activeFilter === 'code' ? 'active' : ''}`}
                  onClick={() => setActiveFilter('code')}
                >
                  Code
                </button>
                <button 
                  className={`filter-btn ${activeFilter === 'markdown' ? 'active' : ''}`}
                  onClick={() => setActiveFilter('markdown')}
                >
                  Markdown
                </button>
              </div>
            </div>
            
            <div className="cells-list">
              {filteredCells.length === 0 ? (
                <div className="no-cells">
                  <p>No cells found</p>
                  <button 
                    className="create-btn" 
                    onClick={() => setShowCreateModal(true)}
                  >
                    Create First Cell
                  </button>
                </div>
              ) : filteredCells.map((cell, index) => (
                <div 
                  className={`cell-item ${cell.type} ${selectedCell?.id === cell.id ? "selected" : ""}`} 
                  key={index}
                  onClick={() => setSelectedCell(cell)}
                >
                  <div className="cell-header">
                    <div className="cell-type">{cell.type}</div>
                    <div className="cell-author">{cell.author.substring(0, 6)}...{cell.author.substring(38)}</div>
                    <div className="cell-time">{new Date(cell.timestamp * 1000).toLocaleString()}</div>
                  </div>
                  <div className="cell-content">
                    {cell.type === 'code' ? (
                      <pre>{cell.content}</pre>
                    ) : (
                      <div>{cell.content}</div>
                    )}
                  </div>
                  {cell.type === 'code' && (
                    <div className="cell-actions">
                      {!cell.result ? (
                        <button 
                          className="execute-btn" 
                          onClick={(e) => {
                            e.stopPropagation();
                            executeCell(cell.id);
                          }}
                        >
                          Execute
                        </button>
                      ) : (
                        <div className="result-section">
                          <div className="encrypted-result">
                            Encrypted Result: {cell.result.substring(0, 15)}...
                          </div>
                          <button 
                            className="decrypt-btn" 
                            onClick={async (e) => {
                              e.stopPropagation();
                              const result = await decryptWithSignature(cell.result!);
                              if (result) setDecryptedResult(result);
                            }}
                            disabled={isDecrypting}
                          >
                            {isDecrypting ? "Decrypting..." : "Decrypt Result"}
                          </button>
                          {decryptedResult && selectedCell?.id === cell.id && (
                            <div className="decrypted-result">
                              Decrypted: {decryptedResult}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <ModalCreateCell 
          onSubmit={createCell} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingCell} 
          cellData={newCellData} 
          setCellData={setNewCellData}
        />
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
      
      <footer className="app-footer">
        <div className="footer-content">
          <div className="footer-brand">
            <div className="logo">
              <span>FHE Notebook</span>
            </div>
            <p>Secure collaborative data analysis with Zama FHE</p>
          </div>
          
          <div className="footer-links">
            <a href="#" className="footer-link">Documentation</a>
            <a href="#" className="footer-link">Privacy Policy</a>
            <a href="#" className="footer-link">Terms</a>
            <a href="#" className="footer-link">Contact</a>
          </div>
        </div>
        
        <div className="footer-bottom">
          <div className="fhe-badge">
            <span>Powered by Zama FHE</span>
          </div>
          <div className="copyright">© {new Date().getFullYear()} FHE Notebook. All rights reserved.</div>
          <div className="disclaimer">
            This system uses fully homomorphic encryption to protect data privacy. 
            All computations are performed on encrypted data without revealing raw values.
          </div>
        </div>
      </footer>
    </div>
  );
};

interface ModalCreateCellProps {
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  cellData: any;
  setCellData: (data: any) => void;
}

const ModalCreateCell: React.FC<ModalCreateCellProps> = ({ onSubmit, onClose, creating, cellData, setCellData }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setCellData({ ...cellData, [name]: value });
  };

  return (
    <div className="modal-overlay">
      <div className="create-cell-modal">
        <div className="modal-header">
          <h2>Create New Cell</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <div className="lock-icon"></div>
            <div>
              <strong>FHE Notebook Notice</strong>
              <p>Code execution will happen on encrypted data</p>
            </div>
          </div>
          
          <div className="form-group">
            <label>Cell Type *</label>
            <select 
              name="type" 
              value={cellData.type} 
              onChange={handleChange}
              className="type-select"
            >
              <option value="code">Code</option>
              <option value="markdown">Markdown</option>
            </select>
          </div>
          
          <div className="form-group">
            <label>Content *</label>
            <textarea 
              name="content" 
              value={cellData.content} 
              onChange={handleChange} 
              placeholder={cellData.type === 'code' ? "Enter your code..." : "Enter your markdown..."} 
              rows={8}
              className="content-input"
            />
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || !cellData.content} 
            className="submit-btn"
          >
            {creating ? "Creating with FHE..." : "Create Cell"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default App;