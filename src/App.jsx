import React, { useState, useRef, useEffect, useCallback } from 'react';

// Grid configuration
const CELL_SIZE = 15;

// Cell types
const CELL_TYPES = {
  EMPTY: 0,
  WALL: 1,
  START: 2,
  GOAL: 3,
  SAND: 5,
  SWAMP: 10,
};

// Algorithm types
const ALGORITHMS = {
  DFS: 'DFS',
  BFS: 'BFS',
  DIJKSTRA: 'Dijkstra',
  ASTAR: 'A*',
  THETA_STAR: 'Theta*',
  JPS: 'JPS',
};

// Color scheme
const COLORS = {
  empty: '#0a0e27',
  wall: '#3d4466', // より明るく視認性向上
  start: '#00ffcc',
  goal: '#ff2d95',
  sand: '#ffa500',
  swamp: '#8b4513',
  open: 'rgba(100, 200, 255, 0.3)',
  closed: 'rgba(150, 100, 255, 0.2)',
  path: '#ffff00',
  scan: 'rgba(0, 255, 204, 0.4)',
};

// Main App Component
export default function PathVizApp() {
  const canvasRef = useRef(null);
  const [gridSize, setGridSize] = useState(40);
  const [grid, setGrid] = useState([]);
  const [selectedBrush, setSelectedBrush] = useState(CELL_TYPES.WALL);
  const [selectedAlgorithm, setSelectedAlgorithm] = useState(ALGORITHMS.DFS);
  const [speed, setSpeed] = useState(50);
  const speedRef = useRef(50); // リアルタイム反映用
  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [drawMode, setDrawMode] = useState('pen'); // 'pen' or 'rect'
  const [rectStart, setRectStart] = useState(null); // 矩形の始点
  const [rectPreview, setRectPreview] = useState(null); // 矩形プレビュー用
  const [zoom, setZoom] = useState(1.0); // ズームレベル
  const [stats, setStats] = useState({ visitedNodes: 0, totalCost: 0, goalReached: null });
  const [visualState, setVisualState] = useState({ open: [], closed: [], path: [], scans: [] });
  
  // 探索制御用のref
  const algorithmControlRef = useRef({ shouldStop: false, shouldPause: false, stepMode: false });
  
  // speedが変更されたらrefも更新
  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);
  
  // Initialize grid
  useEffect(() => {
    const newGrid = Array(gridSize).fill(null).map(() => 
      Array(gridSize).fill(null).map(() => ({
        type: CELL_TYPES.EMPTY,
        cost: 1,
        goalId: null
      }))
    );
    
    // Set default start and goal
    const startPos = Math.floor(gridSize * 0.125); // 5/40 = 0.125
    const goalPos = Math.floor(gridSize * 0.85); // 34/40 = 0.85
    newGrid[startPos][startPos] = { type: CELL_TYPES.START, cost: 1, goalId: null };
    newGrid[goalPos][goalPos] = { type: CELL_TYPES.GOAL, cost: 1, goalId: 1 };
    
    setGrid(newGrid);
  }, [gridSize]);

  // Draw grid
  useEffect(() => {
    if (!canvasRef.current || grid.length === 0) return;
    
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    
    // Clear canvas
    ctx.fillStyle = '#0a0e27';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    // Draw cells
    for (let y = 0; y < gridSize; y++) {
      for (let x = 0; x < gridSize; x++) {
        const cell = grid[y][x];
        const posX = x * CELL_SIZE;
        const posY = y * CELL_SIZE;
        
        // Base cell color
        let color = COLORS.empty;
        if (cell.type === CELL_TYPES.WALL) color = COLORS.wall;
        else if (cell.type === CELL_TYPES.START) color = COLORS.start;
        else if (cell.type === CELL_TYPES.GOAL) color = COLORS.goal;
        else if (cell.type === CELL_TYPES.SAND) color = COLORS.sand;
        else if (cell.type === CELL_TYPES.SWAMP) color = COLORS.swamp;
        
        ctx.fillStyle = color;
        ctx.fillRect(posX, posY, CELL_SIZE - 1, CELL_SIZE - 1);
        
        // Draw goal ID
        if (cell.type === CELL_TYPES.GOAL && cell.goalId) {
          ctx.fillStyle = '#000';
          ctx.font = 'bold 8px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`G${cell.goalId}`, posX + CELL_SIZE / 2, posY + CELL_SIZE / 2);
        }
      }
    }
    
    // Draw visualization states
    // Closed cells
    visualState.closed.forEach(([y, x]) => {
      ctx.fillStyle = COLORS.closed;
      ctx.fillRect(x * CELL_SIZE, y * CELL_SIZE, CELL_SIZE - 1, CELL_SIZE - 1);
    });
    
    // Open cells
    visualState.open.forEach(([y, x]) => {
      ctx.fillStyle = COLORS.open;
      ctx.fillRect(x * CELL_SIZE, y * CELL_SIZE, CELL_SIZE - 1, CELL_SIZE - 1);
    });
    
    // JPS scan lines
    visualState.scans.forEach(([y1, x1, y2, x2]) => {
      ctx.strokeStyle = COLORS.scan;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x1 * CELL_SIZE + CELL_SIZE / 2, y1 * CELL_SIZE + CELL_SIZE / 2);
      ctx.lineTo(x2 * CELL_SIZE + CELL_SIZE / 2, y2 * CELL_SIZE + CELL_SIZE / 2);
      ctx.stroke();
    });
    
    // Path
    if (visualState.path.length > 1) {
      ctx.strokeStyle = COLORS.path;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      visualState.path.forEach(([y, x], idx) => {
        const posX = x * CELL_SIZE + CELL_SIZE / 2;
        const posY = y * CELL_SIZE + CELL_SIZE / 2;
        if (idx === 0) ctx.moveTo(posX, posY);
        else ctx.lineTo(posX, posY);
      });
      ctx.stroke();
    }
    
    // 矩形選択モード: 始点のハイライト
    if (drawMode === 'rect' && rectStart) {
      const [startY, startX] = rectStart;
      ctx.strokeStyle = '#00ffcc';
      ctx.lineWidth = 3;
      ctx.strokeRect(startX * CELL_SIZE, startY * CELL_SIZE, CELL_SIZE, CELL_SIZE);
      
      // 始点に×印を描画
      ctx.strokeStyle = '#00ffcc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(startX * CELL_SIZE + 3, startY * CELL_SIZE + 3);
      ctx.lineTo((startX + 1) * CELL_SIZE - 3, (startY + 1) * CELL_SIZE - 3);
      ctx.moveTo((startX + 1) * CELL_SIZE - 3, startY * CELL_SIZE + 3);
      ctx.lineTo(startX * CELL_SIZE + 3, (startY + 1) * CELL_SIZE - 3);
      ctx.stroke();
    }
    
    // 矩形選択モード: プレビュー範囲
    if (drawMode === 'rect' && rectPreview) {
      const { minY, maxY, minX, maxX } = rectPreview;
      ctx.fillStyle = 'rgba(0, 255, 204, 0.15)';
      ctx.fillRect(
        minX * CELL_SIZE, 
        minY * CELL_SIZE, 
        (maxX - minX + 1) * CELL_SIZE, 
        (maxY - minY + 1) * CELL_SIZE
      );
      ctx.strokeStyle = '#00ffcc';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.strokeRect(
        minX * CELL_SIZE, 
        minY * CELL_SIZE, 
        (maxX - minX + 1) * CELL_SIZE, 
        (maxY - minY + 1) * CELL_SIZE
      );
      ctx.setLineDash([]); // Reset dash
    }
    
  }, [grid, visualState, drawMode, rectStart, rectPreview]);

  // マウス移動時のプレビュー更新
  const handleCanvasMouseMove = useCallback((e) => {
    if (drawMode !== 'rect' || !rectStart || isRunning || isPaused) {
      if (rectPreview) setRectPreview(null);
      return;
    }
    
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor((e.clientX - rect.left) / (rect.width / gridSize));
    const y = Math.floor((e.clientY - rect.top) / (rect.height / gridSize));
    
    if (x < 0 || x >= gridSize || y < 0 || y >= gridSize) return;
    
    const [startY, startX] = rectStart;
    const minY = Math.min(startY, y);
    const maxY = Math.max(startY, y);
    const minX = Math.min(startX, x);
    const maxX = Math.max(startX, x);
    
    setRectPreview({ minY, maxY, minX, maxX });
  }, [drawMode, rectStart, isRunning, isPaused, gridSize, rectPreview]);

  // 右クリックで選択解除
  const handleCanvasRightClick = useCallback((e) => {
    e.preventDefault();
    if (drawMode === 'rect' && rectStart) {
      setRectStart(null);
      setRectPreview(null);
    }
  }, [drawMode, rectStart]);

  // Handle canvas click/drag
  const handleCanvasInteraction = useCallback((e) => {
    if (isRunning || isPaused) return; // 探索中はマップ編集不可
    
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor((e.clientX - rect.left) / (rect.width / gridSize));
    const y = Math.floor((e.clientY - rect.top) / (rect.height / gridSize));
    
    if (x < 0 || x >= gridSize || y < 0 || y >= gridSize) return;
    
    // 矩形モードの場合
    if (drawMode === 'rect') {
      if (!rectStart) {
        // 始点を設定
        setRectStart([y, x]);
      } else {
        // 終点が設定されたら矩形を塗りつぶす
        const [startY, startX] = rectStart;
        const minY = Math.min(startY, y);
        const maxY = Math.max(startY, y);
        const minX = Math.min(startX, x);
        const maxX = Math.max(startX, x);
        
        setGrid(prevGrid => {
          const newGrid = prevGrid.map(row => row.map(cell => ({ ...cell })));
          
          for (let ry = minY; ry <= maxY; ry++) {
            for (let rx = minX; rx <= maxX; rx++) {
              // スタートとゴールは保護（selectedBrushがSTARTまたはGOALの場合を除く）
              if (selectedBrush === CELL_TYPES.START) {
                // 既存のスタートを削除
                for (let i = 0; i < gridSize; i++) {
                  for (let j = 0; j < gridSize; j++) {
                    if (newGrid[i][j].type === CELL_TYPES.START) {
                      newGrid[i][j] = { type: CELL_TYPES.EMPTY, cost: 1, goalId: null };
                    }
                  }
                }
                newGrid[ry][rx] = { type: CELL_TYPES.START, cost: 1, goalId: null };
                break; // スタートは1つだけ
              } else if (selectedBrush === CELL_TYPES.GOAL) {
                const existingGoals = [];
                for (let i = 0; i < gridSize; i++) {
                  for (let j = 0; j < gridSize; j++) {
                    if (newGrid[i][j].type === CELL_TYPES.GOAL) {
                      existingGoals.push(newGrid[i][j].goalId);
                    }
                  }
                }
                const nextId = existingGoals.length > 0 ? Math.max(...existingGoals) + 1 : 1;
                newGrid[ry][rx] = { type: CELL_TYPES.GOAL, cost: 1, goalId: nextId };
              } else if (selectedBrush === CELL_TYPES.SAND) {
                if (newGrid[ry][rx].type !== CELL_TYPES.START && newGrid[ry][rx].type !== CELL_TYPES.GOAL) {
                  newGrid[ry][rx] = { type: CELL_TYPES.SAND, cost: 5, goalId: null };
                }
              } else if (selectedBrush === CELL_TYPES.SWAMP) {
                if (newGrid[ry][rx].type !== CELL_TYPES.START && newGrid[ry][rx].type !== CELL_TYPES.GOAL) {
                  newGrid[ry][rx] = { type: CELL_TYPES.SWAMP, cost: 10, goalId: null };
                }
              } else if (selectedBrush === CELL_TYPES.WALL) {
                if (newGrid[ry][rx].type !== CELL_TYPES.START && newGrid[ry][rx].type !== CELL_TYPES.GOAL) {
                  newGrid[ry][rx] = { type: CELL_TYPES.WALL, cost: 1, goalId: null };
                }
              } else if (selectedBrush === CELL_TYPES.EMPTY) {
                if (newGrid[ry][rx].type !== CELL_TYPES.START) {
                  newGrid[ry][rx] = { type: CELL_TYPES.EMPTY, cost: 1, goalId: null };
                }
              }
            }
            if (selectedBrush === CELL_TYPES.START) break; // スタートは1つだけ
          }
          
          return newGrid;
        });
        
        setRectStart(null); // 矩形描画完了
        setRectPreview(null); // プレビューもクリア
      }
      return;
    }
    
    // 通常モード（既存のロジック）
    setGrid(prevGrid => {
      const newGrid = prevGrid.map(row => row.map(cell => ({ ...cell })));
      
      // Don't overwrite start/goal unless explicitly selected
      if (selectedBrush === CELL_TYPES.START) {
        // Remove existing start
        for (let i = 0; i < gridSize; i++) {
          for (let j = 0; j < gridSize; j++) {
            if (newGrid[i][j].type === CELL_TYPES.START) {
              newGrid[i][j] = { type: CELL_TYPES.EMPTY, cost: 1, goalId: null };
            }
          }
        }
        newGrid[y][x] = { type: CELL_TYPES.START, cost: 1, goalId: null };
      } else if (selectedBrush === CELL_TYPES.GOAL) {
        // Add new goal with next ID
        const existingGoals = [];
        for (let i = 0; i < gridSize; i++) {
          for (let j = 0; j < gridSize; j++) {
            if (newGrid[i][j].type === CELL_TYPES.GOAL) {
              existingGoals.push(newGrid[i][j].goalId);
            }
          }
        }
        const nextId = existingGoals.length > 0 ? Math.max(...existingGoals) + 1 : 1;
        newGrid[y][x] = { type: CELL_TYPES.GOAL, cost: 1, goalId: nextId };
      } else if (selectedBrush === CELL_TYPES.SAND) {
        if (newGrid[y][x].type !== CELL_TYPES.START && newGrid[y][x].type !== CELL_TYPES.GOAL) {
          newGrid[y][x] = { type: CELL_TYPES.SAND, cost: 5, goalId: null };
        }
      } else if (selectedBrush === CELL_TYPES.SWAMP) {
        if (newGrid[y][x].type !== CELL_TYPES.START && newGrid[y][x].type !== CELL_TYPES.GOAL) {
          newGrid[y][x] = { type: CELL_TYPES.SWAMP, cost: 10, goalId: null };
        }
      } else if (selectedBrush === CELL_TYPES.WALL) {
        if (newGrid[y][x].type !== CELL_TYPES.START && newGrid[y][x].type !== CELL_TYPES.GOAL) {
          newGrid[y][x] = { type: CELL_TYPES.WALL, cost: 1, goalId: null };
        }
      } else if (selectedBrush === CELL_TYPES.EMPTY) {
        // EMPTYブラシはゴールを削除できる（スタートは保護）
        if (newGrid[y][x].type !== CELL_TYPES.START) {
          newGrid[y][x] = { type: CELL_TYPES.EMPTY, cost: 1, goalId: null };
        }
      }
      
      return newGrid;
    });
  }, [selectedBrush, isRunning, isPaused, drawMode, rectStart, gridSize]);

  // 探索制御関数
  const handlePause = () => {
    setIsPaused(true);
    algorithmControlRef.current.shouldPause = true;
  };

  const handleResume = () => {
    setIsPaused(false);
    algorithmControlRef.current.shouldPause = false;
  };

  const handleStep = () => {
    if (!isPaused) return;
    algorithmControlRef.current.stepMode = true;
    algorithmControlRef.current.shouldPause = false;
  };

  // Reset function
  const handleReset = () => {
    algorithmControlRef.current.shouldStop = true;
    algorithmControlRef.current.shouldPause = false;
    algorithmControlRef.current.stepMode = false;
    setIsRunning(false);
    setIsPaused(false);
    setVisualState({ open: [], closed: [], path: [], scans: [] });
    setStats({ visitedNodes: 0, totalCost: 0, goalReached: null });
  };

  // Run algorithm
  const handleRun = async () => {
    if (isRunning) return;
    
    // Find start and goals
    let start = null;
    const goals = [];
    
    for (let y = 0; y < gridSize; y++) {
      for (let x = 0; x < gridSize; x++) {
        if (grid[y][x].type === CELL_TYPES.START) start = [y, x];
        if (grid[y][x].type === CELL_TYPES.GOAL) goals.push([y, x, grid[y][x].goalId]);
      }
    }
    
    if (!start || goals.length === 0) {
      alert('Please place a start point and at least one goal!');
      return;
    }
    
    // 制御フラグの初期化（一時停止状態から開始）
    algorithmControlRef.current = { shouldStop: false, shouldPause: true, stepMode: false };
    
    setIsRunning(true);
    setIsPaused(true); // 一時停止状態から開始
    setVisualState({ open: [], closed: [], path: [], scans: [] });
    setStats({ visitedNodes: 0, totalCost: 0, goalReached: null });
    
    // Run selected algorithm
    if (selectedAlgorithm === ALGORITHMS.DIJKSTRA) {
      await runDijkstra(start, goals);
    } else if (selectedAlgorithm === ALGORITHMS.ASTAR) {
      await runAStar(start, goals);
    } else if (selectedAlgorithm === ALGORITHMS.THETA_STAR) {
      await runThetaStar(start, goals);
    } else if (selectedAlgorithm === ALGORITHMS.JPS) {
      await runJPS(start, goals);
    } else if (selectedAlgorithm === ALGORITHMS.DFS) {
      await runDFS(start, goals);
    } else if (selectedAlgorithm === ALGORITHMS.BFS) {
      await runBFS(start, goals);
    }
    
    if (!algorithmControlRef.current.shouldStop) {
      setIsRunning(false);
      setIsPaused(false);
    }
  };

  // Dijkstra's Algorithm
  const runDijkstra = async (start, goals) => {
    const dist = Array(gridSize).fill(null).map(() => Array(gridSize).fill(Infinity));
    const parent = Array(gridSize).fill(null).map(() => Array(gridSize).fill(null));
    const visited = Array(gridSize).fill(null).map(() => Array(gridSize).fill(false));
    
    const pq = [[0, start[0], start[1]]]; // [cost, y, x]
    dist[start[0]][start[1]] = 0;
    
    const goalSet = new Set(goals.map(([y, x]) => `${y},${x}`));
    let foundGoal = null;
    
    const directions = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    
    while (pq.length > 0 && !foundGoal) {
      // 停止チェック
      if (algorithmControlRef.current.shouldStop) return;
      
      // 一時停止チェック
      while (algorithmControlRef.current.shouldPause && !algorithmControlRef.current.stepMode) {
        await new Promise(resolve => setTimeout(resolve, 50));
        if (algorithmControlRef.current.shouldStop) return;
      }
      if (algorithmControlRef.current.stepMode) {
        algorithmControlRef.current.stepMode = false;
        algorithmControlRef.current.shouldPause = true;
      }
      
      pq.sort((a, b) => a[0] - b[0]);
      const [cost, y, x] = pq.shift();
      
      if (visited[y][x]) continue;
      visited[y][x] = true;
      
      // Update visualization
      const closedCells = [];
      const openCells = [];
      for (let i = 0; i < gridSize; i++) {
        for (let j = 0; j < gridSize; j++) {
          if (visited[i][j] && grid[i][j].type !== CELL_TYPES.START && grid[i][j].type !== CELL_TYPES.GOAL) {
            closedCells.push([i, j]);
          }
        }
      }
      pq.forEach(([, py, px]) => {
        if (!visited[py][px] && grid[py][px].type !== CELL_TYPES.START && grid[py][px].type !== CELL_TYPES.GOAL) {
          openCells.push([py, px]);
        }
      });
      
      setVisualState(prev => ({ ...prev, open: openCells, closed: closedCells }));
      setStats(prev => ({ ...prev, visitedNodes: closedCells.length }));
      
      await new Promise(resolve => setTimeout(resolve, Math.max(1, 500 - speedRef.current * 5)));
      
      // Check if goal reached
      if (goalSet.has(`${y},${x}`)) {
        foundGoal = [y, x];
        const goalInfo = goals.find(([gy, gx]) => gy === y && gx === x);
        setStats(prev => ({ ...prev, totalCost: cost, goalReached: goalInfo[2] }));
        break;
      }
      
      // Explore neighbors
      for (const [dy, dx] of directions) {
        const ny = y + dy;
        const nx = x + dx;
        
        if (ny < 0 || ny >= gridSize || nx < 0 || nx >= gridSize) continue;
        if (grid[ny][nx].type === CELL_TYPES.WALL) continue;
        if (visited[ny][nx]) continue;
        
        const newCost = cost + grid[ny][nx].cost;
        
        if (newCost < dist[ny][nx]) {
          dist[ny][nx] = newCost;
          parent[ny][nx] = [y, x];
          pq.push([newCost, ny, nx]);
        }
      }
    }
    
    // Reconstruct path
    if (foundGoal) {
      const path = [];
      let current = foundGoal;
      while (current) {
        path.unshift(current);
        current = parent[current[0]][current[1]];
      }
      setVisualState(prev => ({ ...prev, path }));
    }
  };

  // A* Algorithm
  const runAStar = async (start, goals) => {
    const heuristic = (y, x) => {
      // Minimum Manhattan distance to any goal
      return Math.min(...goals.map(([gy, gx]) => Math.abs(y - gy) + Math.abs(x - gx)));
    };
    
    const gScore = Array(gridSize).fill(null).map(() => Array(gridSize).fill(Infinity));
    const fScore = Array(gridSize).fill(null).map(() => Array(gridSize).fill(Infinity));
    const parent = Array(gridSize).fill(null).map(() => Array(gridSize).fill(null));
    const visited = Array(gridSize).fill(null).map(() => Array(gridSize).fill(false));
    
    gScore[start[0]][start[1]] = 0;
    fScore[start[0]][start[1]] = heuristic(start[0], start[1]);
    
    const openSet = [[fScore[start[0]][start[1]], start[0], start[1]]];
    const goalSet = new Set(goals.map(([y, x]) => `${y},${x}`));
    let foundGoal = null;
    
    const directions = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    
    while (openSet.length > 0 && !foundGoal) {
      // 停止チェック
      if (algorithmControlRef.current.shouldStop) return;
      
      // 一時停止チェック
      while (algorithmControlRef.current.shouldPause && !algorithmControlRef.current.stepMode) {
        await new Promise(resolve => setTimeout(resolve, 50));
        if (algorithmControlRef.current.shouldStop) return;
      }
      if (algorithmControlRef.current.stepMode) {
        algorithmControlRef.current.stepMode = false;
        algorithmControlRef.current.shouldPause = true;
      }
      
      openSet.sort((a, b) => a[0] - b[0]);
      const [, y, x] = openSet.shift();
      
      if (visited[y][x]) continue;
      visited[y][x] = true;
      
      // Update visualization
      const closedCells = [];
      const openCells = [];
      for (let i = 0; i < gridSize; i++) {
        for (let j = 0; j < gridSize; j++) {
          if (visited[i][j] && grid[i][j].type !== CELL_TYPES.START && grid[i][j].type !== CELL_TYPES.GOAL) {
            closedCells.push([i, j]);
          }
        }
      }
      openSet.forEach(([, py, px]) => {
        if (!visited[py][px] && grid[py][px].type !== CELL_TYPES.START && grid[py][px].type !== CELL_TYPES.GOAL) {
          openCells.push([py, px]);
        }
      });
      
      setVisualState(prev => ({ ...prev, open: openCells, closed: closedCells }));
      setStats(prev => ({ ...prev, visitedNodes: closedCells.length }));
      
      await new Promise(resolve => setTimeout(resolve, Math.max(1, 500 - speedRef.current * 5)));
      
      // Check if goal reached
      if (goalSet.has(`${y},${x}`)) {
        foundGoal = [y, x];
        const goalInfo = goals.find(([gy, gx]) => gy === y && gx === x);
        setStats(prev => ({ ...prev, totalCost: gScore[y][x], goalReached: goalInfo[2] }));
        break;
      }
      
      // Explore neighbors
      for (const [dy, dx] of directions) {
        const ny = y + dy;
        const nx = x + dx;
        
        if (ny < 0 || ny >= gridSize || nx < 0 || nx >= gridSize) continue;
        if (grid[ny][nx].type === CELL_TYPES.WALL) continue;
        if (visited[ny][nx]) continue;
        
        const tentativeGScore = gScore[y][x] + grid[ny][nx].cost;
        
        if (tentativeGScore < gScore[ny][nx]) {
          parent[ny][nx] = [y, x];
          gScore[ny][nx] = tentativeGScore;
          fScore[ny][nx] = tentativeGScore + heuristic(ny, nx);
          openSet.push([fScore[ny][nx], ny, nx]);
        }
      }
    }
    
    // Reconstruct path
    if (foundGoal) {
      const path = [];
      let current = foundGoal;
      while (current) {
        path.unshift(current);
        current = parent[current[0]][current[1]];
      }
      setVisualState(prev => ({ ...prev, path }));
    }
  };

  // Theta* Algorithm
  const runThetaStar = async (start, goals) => {
    const heuristic = (y, x) => {
      // Euclidean distance to nearest goal
      return Math.min(...goals.map(([gy, gx]) => Math.sqrt((y - gy) ** 2 + (x - gx) ** 2)));
    };
    
    // Line of Sight check (Bresenham's line algorithm)
    const lineOfSight = (y1, x1, y2, x2) => {
      let dx = Math.abs(x2 - x1);
      let dy = Math.abs(y2 - y1);
      let sx = x1 < x2 ? 1 : -1;
      let sy = y1 < y2 ? 1 : -1;
      let err = dx - dy;
      
      let x = x1;
      let y = y1;
      
      while (true) {
        // Check if current cell is blocked
        if (grid[y][x].type === CELL_TYPES.WALL) {
          return false;
        }
        
        if (x === x2 && y === y2) break;
        
        let e2 = 2 * err;
        if (e2 > -dy) {
          err -= dy;
          x += sx;
        }
        if (e2 < dx) {
          err += dx;
          y += sy;
        }
      }
      
      return true;
    };
    
    const gScore = Array(gridSize).fill(null).map(() => Array(gridSize).fill(Infinity));
    const fScore = Array(gridSize).fill(null).map(() => Array(gridSize).fill(Infinity));
    const parent = Array(gridSize).fill(null).map(() => Array(gridSize).fill(null));
    const visited = Array(gridSize).fill(null).map(() => Array(gridSize).fill(false));
    
    gScore[start[0]][start[1]] = 0;
    fScore[start[0]][start[1]] = heuristic(start[0], start[1]);
    
    const openSet = [[fScore[start[0]][start[1]], start[0], start[1]]];
    const goalSet = new Set(goals.map(([y, x]) => `${y},${x}`));
    let foundGoal = null;
    
    const directions = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];
    
    while (openSet.length > 0 && !foundGoal) {
      // 停止チェック
      if (algorithmControlRef.current.shouldStop) return;
      
      // 一時停止チェック
      while (algorithmControlRef.current.shouldPause && !algorithmControlRef.current.stepMode) {
        await new Promise(resolve => setTimeout(resolve, 50));
        if (algorithmControlRef.current.shouldStop) return;
      }
      if (algorithmControlRef.current.stepMode) {
        algorithmControlRef.current.stepMode = false;
        algorithmControlRef.current.shouldPause = true;
      }
      
      openSet.sort((a, b) => a[0] - b[0]);
      const [, y, x] = openSet.shift();
      
      if (visited[y][x]) continue;
      visited[y][x] = true;
      
      // Update visualization
      const closedCells = [];
      const openCells = [];
      for (let i = 0; i < gridSize; i++) {
        for (let j = 0; j < gridSize; j++) {
          if (visited[i][j] && grid[i][j].type !== CELL_TYPES.START && grid[i][j].type !== CELL_TYPES.GOAL) {
            closedCells.push([i, j]);
          }
        }
      }
      openSet.forEach(([, py, px]) => {
        if (!visited[py][px] && grid[py][px].type !== CELL_TYPES.START && grid[py][px].type !== CELL_TYPES.GOAL) {
          openCells.push([py, px]);
        }
      });
      
      setVisualState(prev => ({ ...prev, open: openCells, closed: closedCells }));
      setStats(prev => ({ ...prev, visitedNodes: closedCells.length }));
      
      await new Promise(resolve => setTimeout(resolve, Math.max(1, 500 - speedRef.current * 5)));
      
      // Check if goal reached
      if (goalSet.has(`${y},${x}`)) {
        foundGoal = [y, x];
        const goalInfo = goals.find(([gy, gx]) => gy === y && gx === x);
        setStats(prev => ({ ...prev, totalCost: gScore[y][x], goalReached: goalInfo[2] }));
        break;
      }
      
      // Explore neighbors
      for (const [dy, dx] of directions) {
        const ny = y + dy;
        const nx = x + dx;
        
        if (ny < 0 || ny >= gridSize || nx < 0 || nx >= gridSize) continue;
        if (grid[ny][nx].type === CELL_TYPES.WALL) continue;
        if (visited[ny][nx]) continue;
        
        // Theta* specific: Check line of sight to parent's parent
        const parentNode = parent[y][x];
        let newGScore;
        let newParent;
        
        if (parentNode && lineOfSight(parentNode[0], parentNode[1], ny, nx)) {
          // Path 2: Direct line from parent's parent
          const [py, px] = parentNode;
          const euclideanDist = Math.sqrt((ny - py) ** 2 + (nx - px) ** 2);
          newGScore = gScore[py][px] + euclideanDist * grid[ny][nx].cost;
          newParent = parentNode;
        } else {
          // Path 1: Standard A* path
          const euclideanDist = Math.sqrt(dy ** 2 + dx ** 2);
          newGScore = gScore[y][x] + euclideanDist * grid[ny][nx].cost;
          newParent = [y, x];
        }
        
        if (newGScore < gScore[ny][nx]) {
          parent[ny][nx] = newParent;
          gScore[ny][nx] = newGScore;
          fScore[ny][nx] = newGScore + heuristic(ny, nx);
          openSet.push([fScore[ny][nx], ny, nx]);
        }
      }
    }
    
    // Reconstruct path
    if (foundGoal) {
      const path = [];
      let current = foundGoal;
      while (current) {
        path.unshift(current);
        current = parent[current[0]][current[1]];
      }
      setVisualState(prev => ({ ...prev, path }));
    }
  };

  // JPS Algorithm (simplified)
  const runJPS = async (start, goals) => {
    const parent = Array(gridSize).fill(null).map(() => Array(gridSize).fill(null));
    const visited = Array(gridSize).fill(null).map(() => Array(gridSize).fill(false));
    const gScore = Array(gridSize).fill(null).map(() => Array(gridSize).fill(Infinity));
    
    gScore[start[0]][start[1]] = 0;
    const openSet = [[0, start[0], start[1], null]]; // [f, y, x, direction]
    const goalSet = new Set(goals.map(([y, x]) => `${y},${x}`));
    let foundGoal = null;
    const scanLines = [];
    
    const heuristic = (y, x) => Math.min(...goals.map(([gy, gx]) => Math.abs(y - gy) + Math.abs(x - gx)));
    
    const isWalkable = (y, x) => {
      return y >= 0 && y < gridSize && x >= 0 && x < gridSize && grid[y][x].type !== CELL_TYPES.WALL;
    };
    
    const jump = (y, x, dy, dx) => {
      const ny = y + dy;
      const nx = x + dx;
      
      if (!isWalkable(ny, nx)) return null;
      
      scanLines.push([y, x, ny, nx]);
      
      if (goalSet.has(`${ny},${nx}`)) return [ny, nx];
      
      // Check for forced neighbors
      if (dy !== 0 && dx !== 0) { // Diagonal
        if ((isWalkable(ny - dy, nx) && !isWalkable(y - dy, x)) ||
            (isWalkable(ny, nx - dx) && !isWalkable(y, x - dx))) {
          return [ny, nx];
        }
        if (jump(ny, nx, dy, 0) || jump(ny, nx, 0, dx)) {
          return [ny, nx];
        }
      } else { // Straight
        if (dy !== 0) {
          if ((isWalkable(ny, nx + 1) && !isWalkable(y, x + 1)) ||
              (isWalkable(ny, nx - 1) && !isWalkable(y, x - 1))) {
            return [ny, nx];
          }
        } else {
          if ((isWalkable(ny + 1, nx) && !isWalkable(y + 1, x)) ||
              (isWalkable(ny - 1, nx) && !isWalkable(y - 1, x))) {
            return [ny, nx];
          }
        }
      }
      
      return jump(ny, nx, dy, dx);
    };
    
    while (openSet.length > 0 && !foundGoal) {
      // 停止チェック
      if (algorithmControlRef.current.shouldStop) return;
      
      // 一時停止チェック
      while (algorithmControlRef.current.shouldPause && !algorithmControlRef.current.stepMode) {
        await new Promise(resolve => setTimeout(resolve, 50));
        if (algorithmControlRef.current.shouldStop) return;
      }
      if (algorithmControlRef.current.stepMode) {
        algorithmControlRef.current.stepMode = false;
        algorithmControlRef.current.shouldPause = true;
      }
      
      openSet.sort((a, b) => a[0] - b[0]);
      const [, y, x, dir] = openSet.shift();
      
      if (visited[y][x]) continue;
      visited[y][x] = true;
      
      // Update visualization
      const closedCells = [];
      const openCells = [];
      for (let i = 0; i < gridSize; i++) {
        for (let j = 0; j < gridSize; j++) {
          if (visited[i][j] && grid[i][j].type !== CELL_TYPES.START && grid[i][j].type !== CELL_TYPES.GOAL) {
            closedCells.push([i, j]);
          }
        }
      }
      openSet.forEach(([, py, px]) => {
        if (!visited[py][px] && grid[py][px].type !== CELL_TYPES.START && grid[py][px].type !== CELL_TYPES.GOAL) {
          openCells.push([py, px]);
        }
      });
      
      setVisualState({ open: openCells, closed: closedCells, path: [], scans: scanLines });
      setStats(prev => ({ ...prev, visitedNodes: closedCells.length }));
      
      await new Promise(resolve => setTimeout(resolve, Math.max(1, 500 - speedRef.current * 5)));
      
      if (goalSet.has(`${y},${x}`)) {
        foundGoal = [y, x];
        const goalInfo = goals.find(([gy, gx]) => gy === y && gx === x);
        setStats(prev => ({ ...prev, totalCost: gScore[y][x], goalReached: goalInfo[2] }));
        break;
      }
      
      // Generate successors
      const directions = [
        [-1, 0], [1, 0], [0, -1], [0, 1],
        [-1, -1], [-1, 1], [1, -1], [1, 1]
      ];
      
      for (const [dy, dx] of directions) {
        const jumpPoint = jump(y, x, dy, dx);
        if (!jumpPoint) continue;
        
        const [jy, jx] = jumpPoint;
        if (visited[jy][jx]) continue;
        
        const ng = gScore[y][x] + Math.abs(jy - y) + Math.abs(jx - x);
        
        if (ng < gScore[jy][jx]) {
          gScore[jy][jx] = ng;
          parent[jy][jx] = [y, x];
          const f = ng + heuristic(jy, jx);
          openSet.push([f, jy, jx, [dy, dx]]);
        }
      }
    }
    
    // Reconstruct path
    if (foundGoal) {
      const path = [];
      let current = foundGoal;
      while (current) {
        path.unshift(current);
        current = parent[current[0]][current[1]];
      }
      setVisualState(prev => ({ ...prev, path }));
    }
  };

  // DFS (Depth-First Search) Algorithm
  const runDFS = async (start, goals) => {
    const parent = Array(gridSize).fill(null).map(() => Array(gridSize).fill(null));
    const visited = Array(gridSize).fill(null).map(() => Array(gridSize).fill(false));
    const stack = [[start[0], start[1]]];
    const goalSet = new Set(goals.map(([y, x]) => `${y},${x}`));
    let foundGoal = null;
    const directions = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    
    while (stack.length > 0 && !foundGoal) {
      // 停止チェック
      if (algorithmControlRef.current.shouldStop) return;
      
      // 一時停止チェック
      while (algorithmControlRef.current.shouldPause && !algorithmControlRef.current.stepMode) {
        await new Promise(resolve => setTimeout(resolve, 50));
        if (algorithmControlRef.current.shouldStop) return;
      }
      if (algorithmControlRef.current.stepMode) {
        algorithmControlRef.current.stepMode = false;
        algorithmControlRef.current.shouldPause = true;
      }
      
      const [y, x] = stack.pop(); // LIFO (Last In First Out)
      
      if (visited[y][x]) continue;
      visited[y][x] = true;
      
      // Update visualization
      const closedCells = [];
      const openCells = [];
      for (let i = 0; i < gridSize; i++) {
        for (let j = 0; j < gridSize; j++) {
          if (visited[i][j] && grid[i][j].type !== CELL_TYPES.START && grid[i][j].type !== CELL_TYPES.GOAL) {
            closedCells.push([i, j]);
          }
        }
      }
      stack.forEach(([py, px]) => {
        if (!visited[py][px] && grid[py][px].type !== CELL_TYPES.START && grid[py][px].type !== CELL_TYPES.GOAL) {
          openCells.push([py, px]);
        }
      });
      
      setVisualState(prev => ({ ...prev, open: openCells, closed: closedCells }));
      setStats(prev => ({ ...prev, visitedNodes: closedCells.length }));
      
      await new Promise(resolve => setTimeout(resolve, Math.max(1, 500 - speedRef.current * 5)));
      
      // Check if goal reached
      if (goalSet.has(`${y},${x}`)) {
        foundGoal = [y, x];
        const goalInfo = goals.find(([gy, gx]) => gy === y && gx === x);
        // DFSは最短経路を保証しないのでコストは計算しない
        setStats(prev => ({ ...prev, goalReached: goalInfo[2] }));
        break;
      }
      
      // Explore neighbors in reverse order to maintain consistent exploration pattern
      for (let i = directions.length - 1; i >= 0; i--) {
        const [dy, dx] = directions[i];
        const ny = y + dy;
        const nx = x + dx;
        
        if (ny < 0 || ny >= gridSize || nx < 0 || nx >= gridSize) continue;
        if (grid[ny][nx].type === CELL_TYPES.WALL) continue;
        if (visited[ny][nx]) continue;
        
        parent[ny][nx] = [y, x];
        stack.push([ny, nx]);
      }
    }
    
    // Reconstruct path
    if (foundGoal) {
      const path = [];
      let current = foundGoal;
      while (current) {
        path.unshift(current);
        current = parent[current[0]][current[1]];
      }
      setVisualState(prev => ({ ...prev, path }));
    }
  };

  // BFS (Breadth-First Search) Algorithm
  const runBFS = async (start, goals) => {
    const parent = Array(gridSize).fill(null).map(() => Array(gridSize).fill(null));
    const visited = Array(gridSize).fill(null).map(() => Array(gridSize).fill(false));
    const queue = [[start[0], start[1]]];
    visited[start[0]][start[1]] = true;
    const goalSet = new Set(goals.map(([y, x]) => `${y},${x}`));
    let foundGoal = null;
    const directions = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    
    while (queue.length > 0 && !foundGoal) {
      // 停止チェック
      if (algorithmControlRef.current.shouldStop) return;
      
      // 一時停止チェック
      while (algorithmControlRef.current.shouldPause && !algorithmControlRef.current.stepMode) {
        await new Promise(resolve => setTimeout(resolve, 50));
        if (algorithmControlRef.current.shouldStop) return;
      }
      if (algorithmControlRef.current.stepMode) {
        algorithmControlRef.current.stepMode = false;
        algorithmControlRef.current.shouldPause = true;
      }
      
      const [y, x] = queue.shift(); // FIFO (First In First Out)
      
      // Update visualization
      const closedCells = [];
      const openCells = [];
      for (let i = 0; i < gridSize; i++) {
        for (let j = 0; j < gridSize; j++) {
          if (visited[i][j] && grid[i][j].type !== CELL_TYPES.START && grid[i][j].type !== CELL_TYPES.GOAL) {
            closedCells.push([i, j]);
          }
        }
      }
      queue.forEach(([py, px]) => {
        if (grid[py][px].type !== CELL_TYPES.START && grid[py][px].type !== CELL_TYPES.GOAL) {
          openCells.push([py, px]);
        }
      });
      
      setVisualState(prev => ({ ...prev, open: openCells, closed: closedCells }));
      setStats(prev => ({ ...prev, visitedNodes: closedCells.length }));
      
      await new Promise(resolve => setTimeout(resolve, Math.max(1, 500 - speedRef.current * 5)));
      
      // Check if goal reached
      if (goalSet.has(`${y},${x}`)) {
        foundGoal = [y, x];
        const goalInfo = goals.find(([gy, gx]) => gy === y && gx === x);
        setStats(prev => ({ ...prev, goalReached: goalInfo[2] }));
        break;
      }
      
      // Explore neighbors
      for (const [dy, dx] of directions) {
        const ny = y + dy;
        const nx = x + dx;
        
        if (ny < 0 || ny >= gridSize || nx < 0 || nx >= gridSize) continue;
        if (grid[ny][nx].type === CELL_TYPES.WALL) continue;
        if (visited[ny][nx]) continue;
        
        visited[ny][nx] = true;
        parent[ny][nx] = [y, x];
        queue.push([ny, nx]);
      }
    }
    
    // Reconstruct path
    if (foundGoal) {
      const path = [];
      let current = foundGoal;
      while (current) {
        path.unshift(current);
        current = parent[current[0]][current[1]];
      }
      setVisualState(prev => ({ ...prev, path }));
    }
  };

  // マップ自動生成: 穴掘り法による迷路
  const generateMaze = () => {
    const newGrid = Array(gridSize).fill(null).map(() => 
      Array(gridSize).fill(null).map(() => ({
        type: CELL_TYPES.WALL,
        cost: 1,
        goalId: null
      }))
    );
    
    const directions = [[-2, 0], [2, 0], [0, -2], [0, 2]];
    
    const carve = (y, x) => {
      newGrid[y][x].type = CELL_TYPES.EMPTY;
      
      // シャッフル
      const shuffled = [...directions].sort(() => Math.random() - 0.5);
      
      for (const [dy, dx] of shuffled) {
        const ny = y + dy;
        const nx = x + dx;
        
        if (ny > 0 && ny < gridSize - 1 && nx > 0 && nx < gridSize - 1 && 
            newGrid[ny][nx].type === CELL_TYPES.WALL) {
          // 間の壁を削除
          newGrid[y + dy / 2][x + dx / 2].type = CELL_TYPES.EMPTY;
          carve(ny, nx);
        }
      }
    };
    
    // 奇数座標から開始
    carve(1, 1);
    
    // スタートとゴールを配置
    newGrid[1][1] = { type: CELL_TYPES.START, cost: 1, goalId: null };
    newGrid[gridSize - 2][gridSize - 2] = { type: CELL_TYPES.GOAL, cost: 1, goalId: 1 };
    
    setGrid(newGrid);
    handleReset();
  };

  // マップ自動生成: セルオートマトンによるダンジョン
  const generateCellularDungeon = () => {
    const randomFillPercent = 45;
    const smoothness = 5;
    
    // 1. 初期化とランダム配置
    let map = Array(gridSize).fill(null).map(() => Array(gridSize).fill(0));
    
    for (let y = 0; y < gridSize; y++) {
      for (let x = 0; x < gridSize; x++) {
        // 端は必ず壁
        if (y === 0 || y === gridSize - 1 || x === 0 || x === gridSize - 1) {
          map[y][x] = 1;
        } else {
          map[y][x] = Math.random() * 100 < randomFillPercent ? 1 : 0;
        }
      }
    }
    
    // 2. セルオートマトンによる平滑化（4-5ルール）
    const getSurroundingWallCount = (y, x, currentMap) => {
      let wallCount = 0;
      for (let ny = y - 1; ny <= y + 1; ny++) {
        for (let nx = x - 1; nx <= x + 1; nx++) {
          if (ny >= 0 && ny < gridSize && nx >= 0 && nx < gridSize) {
            if (ny !== y || nx !== x) {
              wallCount += currentMap[ny][nx];
            }
          } else {
            wallCount++; // 範囲外は壁としてカウント
          }
        }
      }
      return wallCount;
    };
    
    for (let i = 0; i < smoothness; i++) {
      const newMap = Array(gridSize).fill(null).map(() => Array(gridSize).fill(0));
      
      for (let y = 0; y < gridSize; y++) {
        for (let x = 0; x < gridSize; x++) {
          const neighbourWalls = getSurroundingWallCount(y, x, map);
          
          if (neighbourWalls > 4) {
            newMap[y][x] = 1;
          } else if (neighbourWalls < 4) {
            newMap[y][x] = 0;
          } else {
            newMap[y][x] = map[y][x];
          }
        }
      }
      
      map = newMap;
    }
    
    // 3. Gridデータに変換
    const newGrid = Array(gridSize).fill(null).map((_, y) => 
      Array(gridSize).fill(null).map((_, x) => ({
        type: map[y][x] === 1 ? CELL_TYPES.WALL : CELL_TYPES.EMPTY,
        cost: 1,
        goalId: null
      }))
    );
    
    // スタートとゴールを配置（床の場所を探す）
    const findEmptySpot = (startY, startX, searchRadius) => {
      for (let r = 0; r < searchRadius; r++) {
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            const y = startY + dy;
            const x = startX + dx;
            if (y > 0 && y < gridSize - 1 && x > 0 && x < gridSize - 1 && 
                newGrid[y][x].type === CELL_TYPES.EMPTY) {
              return [y, x];
            }
          }
        }
      }
      return [startY, startX];
    };
    
    const [startY, startX] = findEmptySpot(5, 5, 10);
    const [goalY, goalX] = findEmptySpot(gridSize - 6, gridSize - 6, 10);
    
    newGrid[startY][startX] = { type: CELL_TYPES.START, cost: 1, goalId: null };
    newGrid[goalY][goalX] = { type: CELL_TYPES.GOAL, cost: 1, goalId: 1 };
    
    setGrid(newGrid);
    handleReset();
  };

  // マップ自動生成: BSP（空間分割）によるダンジョン
  const generateBSPDungeon = () => {
    const minRoomSize = 6;
    const maxIteration = 4;
    
    // Node class
    class Node {
      constructor(area) {
        this.area = area; // {x, y, width, height}
        this.room = null;
        this.corridors = [];
        this.left = null;
        this.right = null;
      }
      
      get isLeaf() {
        return this.left === null && this.right === null;
      }
      
      createRoom(minSize) {
        const w = Math.floor(Math.random() * (this.area.width - minSize - 2)) + minSize;
        const h = Math.floor(Math.random() * (this.area.height - minSize - 2)) + minSize;
        const x = this.area.x + Math.floor(Math.random() * (this.area.width - w - 1)) + 1;
        const y = this.area.y + Math.floor(Math.random() * (this.area.height - h - 1)) + 1;
        this.room = { x, y, width: w, height: h };
      }
      
      getCenter() {
        if (this.isLeaf) {
          return {
            x: Math.floor(this.room.x + this.room.width / 2),
            y: Math.floor(this.room.y + this.room.height / 2)
          };
        }
        return this.left.getCenter();
      }
    }
    
    // Split function
    const splitNode = (node, iteration) => {
      if (iteration >= maxIteration || 
          node.area.width < minRoomSize * 2 || 
          node.area.height < minRoomSize * 2) {
        node.createRoom(minRoomSize);
        return;
      }
      
      let splitHorizontal = Math.random() > 0.5;
      if (node.area.width > node.area.height * 1.2) splitHorizontal = false;
      else if (node.area.height > node.area.width * 1.2) splitHorizontal = true;
      
      const splitPos = splitHorizontal
        ? Math.floor(Math.random() * (node.area.height - minRoomSize * 2)) + minRoomSize
        : Math.floor(Math.random() * (node.area.width - minRoomSize * 2)) + minRoomSize;
      
      if (splitHorizontal) {
        node.left = new Node({
          x: node.area.x,
          y: node.area.y,
          width: node.area.width,
          height: splitPos
        });
        node.right = new Node({
          x: node.area.x,
          y: node.area.y + splitPos,
          width: node.area.width,
          height: node.area.height - splitPos
        });
      } else {
        node.left = new Node({
          x: node.area.x,
          y: node.area.y,
          width: splitPos,
          height: node.area.height
        });
        node.right = new Node({
          x: node.area.x + splitPos,
          y: node.area.y,
          width: node.area.width - splitPos,
          height: node.area.height
        });
      }
      
      splitNode(node.left, iteration + 1);
      splitNode(node.right, iteration + 1);
      
      connectRooms(node.left, node.right);
    };
    
    // Connect rooms
    const connectRooms = (left, right) => {
      const centerLeft = left.getCenter();
      const centerRight = right.getCenter();
      
      // Horizontal corridor
      left.corridors.push({
        x: Math.min(centerLeft.x, centerRight.x),
        y: centerLeft.y,
        width: Math.abs(centerLeft.x - centerRight.x) + 1,
        height: 1
      });
      
      // Vertical corridor
      left.corridors.push({
        x: centerRight.x,
        y: Math.min(centerLeft.y, centerRight.y),
        width: 1,
        height: Math.abs(centerLeft.y - centerRight.y) + 1
      });
    };
    
    // Fill map data
    const fillMapData = (node, mapData) => {
      if (!node) return;
      
      if (node.isLeaf && node.room) {
        // Fill room (protect edges)
        for (let x = node.room.x; x < node.room.x + node.room.width; x++) {
          for (let y = node.room.y; y < node.room.y + node.room.height; y++) {
            if (x > 0 && x < gridSize - 1 && y > 0 && y < gridSize - 1) {
              mapData[y][x] = 1;
            }
          }
        }
      }
      
      // Fill corridors (protect edges)
      node.corridors.forEach(corridor => {
        for (let x = corridor.x; x < corridor.x + corridor.width; x++) {
          for (let y = corridor.y; y < corridor.y + corridor.height; y++) {
            if (x > 0 && x < gridSize - 1 && y > 0 && y < gridSize - 1) {
              mapData[y][x] = 1;
            }
          }
        }
      });
      
      fillMapData(node.left, mapData);
      fillMapData(node.right, mapData);
    };
    
    // 1. Initialize map (all walls)
    const mapData = Array(gridSize).fill(null).map(() => Array(gridSize).fill(0));
    
    // 2. BSP split
    const root = new Node({ x: 0, y: 0, width: gridSize, height: gridSize });
    splitNode(root, 0);
    
    // 3. Fill rooms and corridors
    fillMapData(root, mapData);
    
    // 4. Convert to grid
    const newGrid = Array(gridSize).fill(null).map((_, y) => 
      Array(gridSize).fill(null).map((_, x) => ({
        type: mapData[y][x] === 1 ? CELL_TYPES.EMPTY : CELL_TYPES.WALL,
        cost: 1,
        goalId: null
      }))
    );
    
    // Find empty spots for start and goal
    const findEmptySpot = (startY, startX, searchRadius) => {
      for (let r = 0; r < searchRadius; r++) {
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            const y = startY + dy;
            const x = startX + dx;
            if (y > 0 && y < gridSize - 1 && x > 0 && x < gridSize - 1 && 
                newGrid[y][x].type === CELL_TYPES.EMPTY) {
              return [y, x];
            }
          }
        }
      }
      return [startY, startX];
    };
    
    const [startY, startX] = findEmptySpot(5, 5, 15);
    const [goalY, goalX] = findEmptySpot(gridSize - 6, gridSize - 6, 15);
    
    newGrid[startY][startX] = { type: CELL_TYPES.START, cost: 1, goalId: null };
    newGrid[goalY][goalX] = { type: CELL_TYPES.GOAL, cost: 1, goalId: 1 };
    
    setGrid(newGrid);
    handleReset();
  };

  return (
    <div style={{
      width: '100vw',
      height: '100vh',
      background: 'linear-gradient(135deg, #0a0e27 0%, #1a1d3a 100%)',
      fontFamily: '"JetBrains Mono", "Fira Code", monospace',
      color: '#e0e0e0',
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden'
    }}>
      {/* Header */}
      <header style={{
        padding: '20px 40px',
        background: 'rgba(0, 0, 0, 0.3)',
        borderBottom: '2px solid #00ffcc',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        backdropFilter: 'blur(10px)'
      }}>
        <div>
          <h1 style={{
            margin: 0,
            fontSize: '28px',
            fontWeight: 700,
            background: 'linear-gradient(90deg, #00ffcc, #ff2d95)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            letterSpacing: '2px'
          }}>
            PathViz
          </h1>
          <p style={{
            margin: '5px 0 0 0',
            fontSize: '11px',
            color: '#888',
            letterSpacing: '1px'
          }}>
            WEIGHTED & JUMPPOINT EXPLORER
          </p>
        </div>
        <div style={{ display: 'flex', gap: '15px' }}>
          <button
            onClick={handleRun}
            disabled={isRunning}
            style={{
              padding: '12px 30px',
              background: isRunning ? '#333' : 'linear-gradient(135deg, #00ffcc, #00cc99)',
              border: 'none',
              borderRadius: '6px',
              color: '#000',
              fontWeight: 700,
              fontSize: '14px',
              cursor: isRunning ? 'not-allowed' : 'pointer',
              fontFamily: 'inherit',
              letterSpacing: '1px',
              boxShadow: isRunning ? 'none' : '0 4px 15px rgba(0, 255, 204, 0.4)',
              transition: 'all 0.3s'
            }}
          >
            {isRunning ? 'RUNNING...' : 'RUN'}
          </button>
          
          {isRunning && !isPaused && (
            <button
              onClick={handlePause}
              style={{
                padding: '12px 25px',
                background: 'rgba(255, 165, 0, 0.2)',
                border: '2px solid #ffa500',
                borderRadius: '6px',
                color: '#ffa500',
                fontWeight: 700,
                fontSize: '14px',
                cursor: 'pointer',
                fontFamily: 'inherit',
                letterSpacing: '1px',
                transition: 'all 0.3s'
              }}
            >
              PAUSE
            </button>
          )}
          
          {isPaused && (
            <>
              <button
                onClick={handleResume}
                style={{
                  padding: '12px 25px',
                  background: 'rgba(0, 255, 204, 0.2)',
                  border: '2px solid #00ffcc',
                  borderRadius: '6px',
                  color: '#00ffcc',
                  fontWeight: 700,
                  fontSize: '14px',
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  letterSpacing: '1px',
                  transition: 'all 0.3s'
                }}
              >
                RESUME
              </button>
              <button
                onClick={handleStep}
                style={{
                  padding: '12px 25px',
                  background: 'rgba(255, 255, 255, 0.1)',
                  border: '2px solid rgba(255, 255, 255, 0.4)',
                  borderRadius: '6px',
                  color: '#fff',
                  fontWeight: 700,
                  fontSize: '14px',
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  letterSpacing: '1px',
                  transition: 'all 0.3s'
                }}
              >
                STEP
              </button>
            </>
          )}
          
          <button
            onClick={handleReset}
            style={{
              padding: '12px 30px',
              background: 'rgba(255, 45, 149, 0.2)',
              border: '2px solid #ff2d95',
              borderRadius: '6px',
              color: '#ff2d95',
              fontWeight: 700,
              fontSize: '14px',
              cursor: 'pointer',
              fontFamily: 'inherit',
              letterSpacing: '1px',
              transition: 'all 0.3s'
            }}
          >
            RESET
          </button>
        </div>
      </header>

      {/* Main content */}
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        {/* Sidebar */}
        <aside style={{
          width: '280px',
          background: 'rgba(0, 0, 0, 0.4)',
          borderRight: '1px solid rgba(255, 255, 255, 0.1)',
          padding: '30px 20px',
          overflowY: 'auto',
          backdropFilter: 'blur(5px)'
        }}>
          {/* Brush selection */}
          <div style={{ marginBottom: '30px' }}>
            <h3 style={{
              margin: '0 0 15px 0',
              fontSize: '13px',
              color: '#00ffcc',
              letterSpacing: '2px',
              textTransform: 'uppercase'
            }}>
              Brush
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {[
                { type: CELL_TYPES.EMPTY, label: 'Void (Cost: 1)', color: COLORS.empty },
                { type: CELL_TYPES.WALL, label: 'Wall', color: COLORS.wall },
                { type: CELL_TYPES.START, label: 'Start', color: COLORS.start },
                { type: CELL_TYPES.GOAL, label: 'Goal', color: COLORS.goal },
                { type: CELL_TYPES.SAND, label: 'Sand (Cost: 5)', color: COLORS.sand },
                { type: CELL_TYPES.SWAMP, label: 'Swamp (Cost: 10)', color: COLORS.swamp },
              ].map(({ type, label, color }) => (
                <button
                  key={type}
                  onClick={() => setSelectedBrush(type)}
                  style={{
                    padding: '10px 15px',
                    background: selectedBrush === type ? 'rgba(255, 255, 255, 0.1)' : 'transparent',
                    border: `2px solid ${selectedBrush === type ? color : 'rgba(255, 255, 255, 0.2)'}`,
                    borderRadius: '4px',
                    color: '#fff',
                    fontSize: '12px',
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    textAlign: 'left',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    transition: 'all 0.2s'
                  }}
                >
                  <div style={{
                    width: '20px',
                    height: '20px',
                    background: color,
                    borderRadius: '3px',
                    border: '1px solid rgba(255, 255, 255, 0.3)'
                  }} />
                  {label}
                </button>
              ))}
            </div>
            
            {/* Draw mode selection */}
            <div style={{ marginTop: '15px' }}>
              <h3 style={{
                margin: '0 0 10px 0',
                fontSize: '11px',
                color: '#888',
                letterSpacing: '1px',
                textTransform: 'uppercase'
              }}>
                Draw Mode
              </h3>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={() => {
                    setDrawMode('pen');
                    setRectStart(null);
                    setRectPreview(null);
                  }}
                  style={{
                    flex: 1,
                    padding: '10px',
                    background: drawMode === 'pen' ? 'rgba(0, 255, 204, 0.2)' : 'rgba(255, 255, 255, 0.05)',
                    border: `2px solid ${drawMode === 'pen' ? '#00ffcc' : 'rgba(255, 255, 255, 0.2)'}`,
                    borderRadius: '4px',
                    color: drawMode === 'pen' ? '#00ffcc' : '#fff',
                    fontSize: '24px',
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    transition: 'all 0.2s',
                    fontWeight: drawMode === 'pen' ? 700 : 400,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '5px'
                  }}
                >
                  ✏️
                  <span style={{ fontSize: '10px', letterSpacing: '1px' }}>PEN</span>
                </button>
                <button
                  onClick={() => {
                    setDrawMode('rect');
                    setRectStart(null);
                    setRectPreview(null);
                  }}
                  style={{
                    flex: 1,
                    padding: '10px',
                    background: drawMode === 'rect' ? 'rgba(0, 255, 204, 0.2)' : 'rgba(255, 255, 255, 0.05)',
                    border: `2px solid ${drawMode === 'rect' ? '#00ffcc' : 'rgba(255, 255, 255, 0.2)'}`,
                    borderRadius: '4px',
                    color: drawMode === 'rect' ? '#00ffcc' : '#fff',
                    fontSize: '24px',
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    transition: 'all 0.2s',
                    fontWeight: drawMode === 'rect' ? 700 : 400,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '5px'
                  }}
                >
                  ▢
                  <span style={{ fontSize: '10px', letterSpacing: '1px' }}>RECT</span>
                </button>
              </div>
              {drawMode === 'rect' && rectStart && (
                <p style={{ 
                  margin: '8px 0 0 0', 
                  fontSize: '11px', 
                  color: '#00ffcc',
                  textAlign: 'center'
                }}>
                  終点をクリック<br/>
                  <span style={{ fontSize: '10px', color: '#888' }}>右クリックで解除</span>
                </p>
              )}
              {drawMode === 'rect' && !rectStart && (
                <p style={{ 
                  margin: '8px 0 0 0', 
                  fontSize: '11px', 
                  color: '#888',
                  textAlign: 'center'
                }}>
                  始点をクリック
                </p>
              )}
            </div>
          </div>

          {/* Grid size control */}
          <div style={{ marginBottom: '30px' }}>
            <h3 style={{
              margin: '0 0 15px 0',
              fontSize: '13px',
              color: '#00ffcc',
              letterSpacing: '2px',
              textTransform: 'uppercase'
            }}>
              Grid Size: {gridSize}x{gridSize}
            </h3>
            <input
              type="range"
              min="20"
              max="80"
              value={gridSize}
              onChange={(e) => setGridSize(Number(e.target.value))}
              disabled={isRunning || isPaused}
              style={{
                width: '100%',
                accentColor: '#00ffcc',
                opacity: (isRunning || isPaused) ? 0.5 : 1
              }}
            />
            <div style={{ 
              display: 'flex', 
              justifyContent: 'space-between', 
              fontSize: '10px', 
              color: '#888',
              marginTop: '5px'
            }}>
              <span>20</span>
              <span>80</span>
            </div>
          </div>

          {/* Zoom control */}
          <div style={{ marginBottom: '30px' }}>
            <h3 style={{
              margin: '0 0 15px 0',
              fontSize: '13px',
              color: '#00ffcc',
              letterSpacing: '2px',
              textTransform: 'uppercase'
            }}>
              Zoom: {Math.round(zoom * 100)}%
            </h3>
            <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
              <button
                onClick={() => setZoom(Math.max(0.25, zoom - 0.25))}
                style={{
                  flex: 1,
                  padding: '10px',
                  background: 'rgba(255, 255, 255, 0.1)',
                  border: '1px solid rgba(255, 255, 255, 0.3)',
                  borderRadius: '4px',
                  color: '#fff',
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  fontSize: '18px',
                  fontWeight: 700,
                  transition: 'all 0.2s'
                }}
              >
                −
              </button>
              <button
                onClick={() => setZoom(1)}
                style={{
                  flex: 1,
                  padding: '10px',
                  background: 'rgba(0, 255, 204, 0.2)',
                  border: '1px solid #00ffcc',
                  borderRadius: '4px',
                  color: '#00ffcc',
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  fontSize: '11px',
                  fontWeight: 700,
                  letterSpacing: '1px',
                  transition: 'all 0.2s'
                }}
              >
                100%
              </button>
              <button
                onClick={() => setZoom(Math.min(3, zoom + 0.25))}
                style={{
                  flex: 1,
                  padding: '10px',
                  background: 'rgba(255, 255, 255, 0.1)',
                  border: '1px solid rgba(255, 255, 255, 0.3)',
                  borderRadius: '4px',
                  color: '#fff',
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  fontSize: '18px',
                  fontWeight: 700,
                  transition: 'all 0.2s'
                }}
              >
                +
              </button>
            </div>
            <input
              type="range"
              min="25"
              max="300"
              step="25"
              value={zoom * 100}
              onChange={(e) => setZoom(Number(e.target.value) / 100)}
              style={{
                width: '100%',
                accentColor: '#00ffcc'
              }}
            />
            <div style={{ 
              display: 'flex', 
              justifyContent: 'space-between', 
              fontSize: '10px', 
              color: '#888',
              marginTop: '5px'
            }}>
              <span>25%</span>
              <span>300%</span>
            </div>
          </div>

          {/* Algorithm selection */}
          <div style={{ marginBottom: '30px' }}>
            <h3 style={{
              margin: '0 0 15px 0',
              fontSize: '13px',
              color: '#ff2d95',
              letterSpacing: '2px',
              textTransform: 'uppercase'
            }}>
              Algorithm
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {Object.values(ALGORITHMS).map(algo => (
                <button
                  key={algo}
                  onClick={() => setSelectedAlgorithm(algo)}
                  style={{
                    padding: '10px 15px',
                    background: selectedAlgorithm === algo ? 'rgba(255, 45, 149, 0.2)' : 'transparent',
                    border: `2px solid ${selectedAlgorithm === algo ? '#ff2d95' : 'rgba(255, 255, 255, 0.2)'}`,
                    borderRadius: '4px',
                    color: '#fff',
                    fontSize: '12px',
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    transition: 'all 0.2s'
                  }}
                >
                  {algo}
                </button>
              ))}
            </div>
          </div>

          {/* Speed control */}
          <div>
            <h3 style={{
              margin: '0 0 15px 0',
              fontSize: '13px',
              color: '#ffa500',
              letterSpacing: '2px',
              textTransform: 'uppercase'
            }}>
              Speed: {speed}
            </h3>
            <input
              type="range"
              min="0"
              max="250"
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              style={{
                width: '100%',
                accentColor: '#ffa500'
              }}
            />
          </div>

          {/* Map generation */}
          <div style={{ marginTop: '30px' }}>
            <h3 style={{
              margin: '0 0 15px 0',
              fontSize: '13px',
              color: '#9d4edd',
              letterSpacing: '2px',
              textTransform: 'uppercase'
            }}>
              Map Generator
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <button
                onClick={generateMaze}
                disabled={isRunning || isPaused}
                style={{
                  padding: '10px 15px',
                  background: 'rgba(157, 78, 221, 0.2)',
                  border: '2px solid #9d4edd',
                  borderRadius: '4px',
                  color: '#fff',
                  fontSize: '12px',
                  cursor: (isRunning || isPaused) ? 'not-allowed' : 'pointer',
                  fontFamily: 'inherit',
                  transition: 'all 0.2s',
                  opacity: (isRunning || isPaused) ? 0.5 : 1
                }}
              >
                Maze (穴掘り法)
              </button>
              <button
                onClick={generateCellularDungeon}
                disabled={isRunning || isPaused}
                style={{
                  padding: '10px 15px',
                  background: 'rgba(157, 78, 221, 0.2)',
                  border: '2px solid #9d4edd',
                  borderRadius: '4px',
                  color: '#fff',
                  fontSize: '12px',
                  cursor: (isRunning || isPaused) ? 'not-allowed' : 'pointer',
                  fontFamily: 'inherit',
                  transition: 'all 0.2s',
                  opacity: (isRunning || isPaused) ? 0.5 : 1
                }}
              >
                Dungeon (セルオートマトン)
              </button>
              <button
                onClick={generateBSPDungeon}
                disabled={isRunning || isPaused}
                style={{
                  padding: '10px 15px',
                  background: 'rgba(157, 78, 221, 0.2)',
                  border: '2px solid #9d4edd',
                  borderRadius: '4px',
                  color: '#fff',
                  fontSize: '12px',
                  cursor: (isRunning || isPaused) ? 'not-allowed' : 'pointer',
                  fontFamily: 'inherit',
                  transition: 'all 0.2s',
                  opacity: (isRunning || isPaused) ? 0.5 : 1
                }}
              >
                BSP (空間分割)
              </button>
            </div>
          </div>
        </aside>

        {/* Canvas area */}
        <main style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px',
          overflow: 'auto'
        }}>
          <canvas
            ref={canvasRef}
            width={gridSize * CELL_SIZE}
            height={gridSize * CELL_SIZE}
            onMouseDown={(e) => {
              setIsDragging(true);
              handleCanvasInteraction(e);
            }}
            onMouseMove={(e) => {
              handleCanvasMouseMove(e);
              if (isDragging) handleCanvasInteraction(e);
            }}
            onMouseUp={() => setIsDragging(false)}
            onMouseLeave={() => {
              setIsDragging(false);
              setRectPreview(null);
            }}
            onContextMenu={handleCanvasRightClick}
            style={{
              border: '2px solid rgba(0, 255, 204, 0.3)',
              borderRadius: '4px',
              cursor: (isRunning || isPaused) ? 'not-allowed' : (drawMode === 'rect' && rectStart ? 'crosshair' : 'crosshair'),
              boxShadow: '0 0 30px rgba(0, 255, 204, 0.2)',
              opacity: (isRunning || isPaused) ? 0.8 : 1,
              width: `${gridSize * CELL_SIZE * zoom}px`,
              height: `${gridSize * CELL_SIZE * zoom}px`,
              imageRendering: zoom > 1 ? 'pixelated' : 'auto'
            }}
          />
        </main>
      </div>

      {/* Footer stats */}
      <footer style={{
        padding: '15px 40px',
        background: 'rgba(0, 0, 0, 0.5)',
        borderTop: '1px solid rgba(255, 255, 255, 0.1)',
        display: 'flex',
        gap: '40px',
        fontSize: '12px',
        backdropFilter: 'blur(10px)'
      }}>
        <div>
          <span style={{ color: '#888' }}>VISITED NODES:</span>{' '}
          <span style={{ color: '#00ffcc', fontWeight: 700 }}>{stats.visitedNodes}</span>
        </div>
        <div>
          <span style={{ color: '#888' }}>TOTAL COST:</span>{' '}
          <span style={{ color: '#ffa500', fontWeight: 700 }}>{stats.totalCost.toFixed(1)}</span>
        </div>
        <div>
          <span style={{ color: '#888' }}>GOAL REACHED:</span>{' '}
          <span style={{ color: '#ff2d95', fontWeight: 700 }}>
            {stats.goalReached ? `G${stats.goalReached}` : '—'}
          </span>
        </div>
      </footer>
    </div>
  );
}