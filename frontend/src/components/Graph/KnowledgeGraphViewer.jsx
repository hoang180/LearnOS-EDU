import './graph.css';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  ReactFlow, 
  Background, 
  Controls, 
  MiniMap, 
  MarkerType,
  useNodesState, 
  useEdgesState 
} from '@xyflow/react';
import ConceptNode from './ConceptNode';
import { 
  Network, 
  BrainCircuit, 
  CheckCircle2, 
  AlertTriangle, 
  X, 
  ArrowRight,
  Layers,
  Sparkles,
  Clock,
  RotateCcw,
  Zap
} from 'lucide-react';

const nodeTypes = {
  conceptNode: ConceptNode,
};

// Automatic DAG Layered Layout Calculation with Time-Warp Ebbinghaus Simulation
function computeDagLayout(graphData, learnerStatesMap, timeWarpDays = 0) {
  if (!graphData) return { initialNodes: [], initialEdges: [] };

  const nodes = Array.isArray(graphData.nodes) ? graphData.nodes : [];
  const edges = Array.isArray(graphData.edges) ? graphData.edges : [];

  // Build adjacency and in-degree maps to compute topological levels
  const adj = {};
  const inDegree = {};
  const conceptById = {};

  nodes.forEach(n => {
    adj[n.id] = [];
    inDegree[n.id] = 0;
    conceptById[n.id] = n;
  });

  edges.forEach(e => {
    // In our DB, source is prerequisite, target is dependent
    if (adj[e.source]) adj[e.source].push(e.target);
    if (inDegree[e.target] !== undefined) inDegree[e.target] += 1;
  });

  // Kahn's algorithm variant to compute depth level for each node
  const levels = {};
  const queue = [];

  nodes.forEach(n => {
    if (inDegree[n.id] === 0) {
      queue.push(n.id);
      levels[n.id] = 0;
    }
  });

  while (queue.length > 0) {
    const curr = queue.shift();
    const currLevel = levels[curr] || 0;

    (adj[curr] || []).forEach(neighbor => {
      levels[neighbor] = Math.max(levels[neighbor] || 0, currLevel + 1);
      inDegree[neighbor] -= 1;
      if (inDegree[neighbor] === 0) {
        queue.push(neighbor);
      }
    });
  }

  // Fallback for any disconnected nodes
  nodes.forEach(n => {
    if (levels[n.id] === undefined) levels[n.id] = 0;
  });

  // Group nodes by level
  const levelGroups = {};
  nodes.forEach(n => {
    const lvl = levels[n.id];
    if (!levelGroups[lvl]) levelGroups[lvl] = [];
    levelGroups[lvl].push(n);
  });

  // Compute simulated effective mastery for all nodes first (needed for prerequisite cascading checks)
  const simulatedMap = {};
  nodes.forEach(node => {
    const state = learnerStatesMap[node.id] || {};
    const rawMastery = state.raw_mastery ?? state.mastery_score ?? 0;
    const stability = state.stability || 3.5;

    let retentionRate = state.retention_rate !== undefined ? state.retention_rate : 1.0;
    let effectiveMastery = state.effective_mastery ?? rawMastery;
    let decayRisk = state.decay_risk_flag || false;

    if (timeWarpDays > 0) {
      // Ebbinghaus Formula: R(t) = exp(-delta_t / S)
      retentionRate = Math.exp(-timeWarpDays / stability);
      effectiveMastery = rawMastery * retentionRate;

      if (effectiveMastery < 0.65 && rawMastery >= 0.50) {
        decayRisk = true;
      }
    }

    simulatedMap[node.id] = {
      rawMastery,
      effectiveMastery,
      retentionRate,
      decayRisk,
      stability
    };
  });

  // Assign X and Y coordinates based on level and index in level
  const initialNodes = [];
  const LEVEL_HEIGHT = 180;
  const NODE_SPACING_X = 260;

  Object.entries(levelGroups).forEach(([lvlStr, groupNodes]) => {
    const lvl = parseInt(lvlStr, 10);
    const count = groupNodes.length;
    const startX = -((count - 1) * NODE_SPACING_X) / 2;

    groupNodes.forEach((node, idx) => {
      const sim = simulatedMap[node.id];
      const effectiveMastery = sim.effectiveMastery;
      const rawMastery = sim.rawMastery;
      const decayRisk = sim.decayRisk;

      // Check if any prerequisite has gap (< 0.50) in simulated state
      const prereqs = edges.filter(e => e.target === node.id).map(e => e.source);
      const prerequisiteGap = prereqs.some(pId => {
        const pSim = simulatedMap[pId];
        return !pSim || pSim.effectiveMastery < 0.50;
      });

      initialNodes.push({
        id: String(node.id),
        type: 'conceptNode',
        position: {
          x: startX + idx * NODE_SPACING_X + 400,
          y: lvl * LEVEL_HEIGHT + 60
        },
        data: {
          id: node.id,
          name: node.name,
          slug: node.slug,
          code: node.code || node.slug,
          description: node.description,
          bloomLevel: node.bloom_level || 'Hiểu sâu và Vận dụng',
          importanceWeight: node.importance_weight || 1.0,
          mastery: effectiveMastery,
          rawMastery: rawMastery,
          retentionRate: sim.retentionRate,
          stability: sim.stability,
          decayRisk: decayRisk,
          prerequisiteGap: prerequisiteGap,
          status: effectiveMastery >= 0.70 ? 'MASTERED' : effectiveMastery > 0.2 ? 'LEARNING' : 'UNLEARNED',
          prereqs: prereqs.map(pId => conceptById[pId]?.name || `Concept #${pId}`)
        }
      });
    });
  });

  const initialEdges = edges.map((e, i) => ({
    id: `e-${e.source}-${e.target}-${i}`,
    source: String(e.source),
    target: String(e.target),
    animated: false,
    style: { stroke: 'var(--line-focus)', strokeWidth: 1.8 },
    markerEnd: {
      type: MarkerType.ArrowClosed,
      width: 14,
      height: 14,
      color: 'var(--line-focus)'
    }
  }));

  return { initialNodes, initialEdges };
}

export default function KnowledgeGraphViewer({ 
  graphData, 
  learnerStates = [], 
  evidenceLogs = [],
  onSelectConceptForAction 
}) {
  const [timeWarpDays, setTimeWarpDays] = useState(0);

  const learnerStatesMap = useMemo(() => {
    const map = {};
    learnerStates.forEach(s => {
      map[s.concept_id] = s;
    });
    return map;
  }, [learnerStates]);

  const { initialNodes, initialEdges } = useMemo(() => {
    return computeDagLayout(graphData, learnerStatesMap, timeWarpDays);
  }, [graphData, learnerStatesMap, timeWarpDays]);

  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const selectedNodeData = nodes.find(node => node.id === selectedNodeId)?.data;

  useEffect(() => {
    setNodes(initialNodes);
    setEdges(initialEdges);
  }, [initialNodes, initialEdges, setNodes, setEdges]);

  useEffect(() => {
    setNodes(current => current.map(node => ({ ...node, data: { ...node.data, isSelected: node.id === selectedNodeId } })));
  }, [selectedNodeId, initialNodes, setNodes]);

  // Compute live stats for the time-warp banner
  const warpStats = useMemo(() => {
    if (!nodes || nodes.length === 0) return { mastered: 0, decay: 0, gap: 0, avgRet: 100 };
    let mastered = 0;
    let decay = 0;
    let gap = 0;
    let totalRet = 0;

    nodes.forEach(n => {
      if (n.data?.mastery >= 0.70) mastered += 1;
      if (n.data?.decayRisk) decay += 1;
      if (n.data?.prerequisiteGap) gap += 1;
      totalRet += (n.data?.retentionRate ?? 1.0);
    });

    return {
      mastered,
      decay,
      gap,
      avgRet: Math.round((totalRet / nodes.length) * 100)
    };
  }, [nodes]);

  const onNodeClick = useCallback((event, node) => {
    setSelectedNodeId(node.id);
  }, []);

  return (
    <div className="graph-viewer-wrapper">
      <div className="graph-header-bar glass-panel">
        <div className="graph-title-group">
          <Network className="title-icon" size={20} />
          <div>
            <h1 className="graph-main-title">Bản đồ tri thức</h1>
            <p className="graph-subtitle">Khám phá kiến thức nền, tiến độ học và mối liên hệ giữa các chủ đề.</p>
          </div>
        </div>

        <div className="graph-legend">
          <div className="legend-item">
            <span className="legend-dot dot-mastered" />
            <span>Đã vững</span>
          </div>
          <div className="legend-item">
            <span className="legend-dot dot-learning" />
            <span>Đang học</span>
          </div>
          <div className="legend-item">
            <span className="legend-dot dot-decay" />
            <span>Cần ôn</span>
          </div>
          <div className="legend-item">
            <span className="legend-dot dot-gap" />
            <span>Thiếu nền</span>
          </div>
        </div>
      </div>

      <div className="timewarp-simulator-bar glass-panel">
        <div className="timewarp-left">
          <div className={`timewarp-icon-box ${timeWarpDays > 0 ? 'active-warp' : ''}`}>
            <Clock size={18} className={timeWarpDays > 0 ? 'text-amber-400' : 'text-emerald-400'} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="timewarp-title font-bold">Dự báo ghi nhớ</span>
              <span className={`timewarp-badge font-mono ${timeWarpDays > 0 ? 'badge-decay' : 'badge-mastered'}`}>
                {timeWarpDays === 0 ? 'Hiện tại' : `+${timeWarpDays} ngày`}
              </span>
            </div>
            <p className="timewarp-sub">
              Ước lượng mức ghi nhớ nếu tạm ngừng ôn tập.
            </p>
          </div>
        </div>

        <div className="timewarp-controls">
          <div className="timewarp-presets">
            <button 
              className={`preset-btn ${timeWarpDays === 0 ? 'active' : ''}`}
              onClick={() => setTimeWarpDays(0)}
              title="Xem trạng thái thực tế hôm nay"
            >
              Hôm nay
            </button>
            <button 
              className={`preset-btn ${timeWarpDays === 3 ? 'active' : ''}`}
              onClick={() => setTimeWarpDays(3)}
              title="Giả lập sau 3 ngày không học"
            >
              +3 ngày
            </button>
            <button 
              className={`preset-btn ${timeWarpDays === 7 ? 'active' : ''}`}
              onClick={() => setTimeWarpDays(7)}
              title="Giả lập sau 1 tuần"
            >
              +7 ngày
            </button>
            <button 
              className={`preset-btn ${timeWarpDays === 14 ? 'active' : ''}`}
              onClick={() => setTimeWarpDays(14)}
              title="Giả lập sau 2 tuần"
            >
              +14 ngày
            </button>
            <button 
              className={`preset-btn ${timeWarpDays === 30 ? 'active' : ''}`}
              onClick={() => setTimeWarpDays(30)}
              title="Giả lập sau 1 tháng"
            >
              +30 ngày
            </button>
          </div>

          <div className="timewarp-slider-wrap">
            <input 
              type="range"
              min="0"
              max="30"
              step="1"
              value={timeWarpDays}
              onChange={(e) => setTimeWarpDays(Number(e.target.value))}
              className="timewarp-slider"
              title="Kéo trượt từ 0 đến 30 ngày"
            />
          </div>

          {timeWarpDays > 0 && (
            <button 
              className="btn btn-secondary btn-sm"
              onClick={() => setTimeWarpDays(0)}
              title="Quay về hiện tại"
            >
              <RotateCcw size={13} />
              <span>Hiện tại</span>
            </button>
          )}
        </div>
      </div>

      {/* Time-Warp Impact Telemetry Banner */}
      {timeWarpDays > 0 && (
        <div className="timewarp-impact-banner animate-fade-in">
          <div className="impact-info">
            <AlertTriangle size={16} className="text-amber-400 flex-shrink-0" />
            <span>
              <strong>Sau {timeWarpDays} ngày:</strong> ghi nhớ trung bình {warpStats.avgRet}%. Có {warpStats.decay} khái niệm cần ôn và {warpStats.gap} khái niệm thiếu nền.
            </span>
          </div>
          <button 
            className="btn btn-primary btn-sm"
            onClick={() => onSelectConceptForAction && onSelectConceptForAction(nodes.find(n => n.data?.decayRisk)?.id || nodes[0]?.id, 'quiz')}
          >
            <Zap size={13} />
            <span>Ôn ngay</span>
          </button>
        </div>
      )}

      {/* Main Graph Canvas */}
      <div className="flow-canvas-container">
        <div className="graph-canvas-caption"><strong>{nodes.length} khái niệm · {edges.length} liên kết</strong></div>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeClick={onNodeClick}
          nodeTypes={nodeTypes}
          fitView
          fitViewOptions={{ padding: 0.15, maxZoom: 1 }}
          minZoom={0.3}
          maxZoom={1.5}
          attributionPosition="bottom-left"
        >
          <Background color="var(--line-light)" gap={24} size={1} />
          <Controls />
          <MiniMap 
            nodeColor={(n) => {
              if (n.data?.decayRisk) return 'var(--decay)';
              if (n.data?.prerequisiteGap) return 'var(--gap)';
              if (n.data?.mastery >= 0.7) return 'var(--mastered)';
              return 'var(--learning)';
            }}
            maskColor="color-mix(in srgb, var(--canvas) 65%, transparent)"
            style={{
              background: 'var(--paper)',
              border: '1px solid var(--line-light)',
              borderRadius: '10px'
            }}
          />
        </ReactFlow>
        {nodes.length === 0 && <div className="graph-empty-state"><Network size={28}/><strong>Chưa có bản đồ tri thức</strong><span>Giảng viên cần nạp tài liệu và tạo các khái niệm cho khóa học.</span></div>}

        {/* Detail Inspector Drawer */}
        {selectedNodeData && (
          <aside className="node-detail-drawer glass-panel animate-fade-in">
            <div className="drawer-header">
              <div className="drawer-title-group">
                <span className="drawer-code">{selectedNodeData.code}</span>
                <h3 className="drawer-title">{selectedNodeData.name}</h3>
              </div>
              <button 
                className="close-drawer-btn" 
                onClick={() => setSelectedNodeId(null)}
                aria-label="Đóng chi tiết khái niệm"
              >
                <X size={18} />
              </button>
            </div>

            <div className="drawer-content">
              {/* Description */}
              <p className="drawer-desc">{selectedNodeData.description || 'Không có mô tả chi tiết.'}</p>

              {/* Badges */}
              <div className="drawer-badges">
                <span className="drawer-badge">Mức tư duy: {selectedNodeData.bloomLevel || 'Hiểu'}</span>
                <span className="drawer-badge">Độ quan trọng: {selectedNodeData.importanceWeight}</span>
              </div>

              {/* Quantitative Metrics Breakdown */}
              <div className="metrics-card">
                <h5 className="metrics-heading">
                  <Layers size={14} />
                  Mức nắm vững
                </h5>

                <div className="metric-row">
                  <span className="metric-name">Nắm vững ban đầu</span>
                  <span className="metric-val">{(selectedNodeData.rawMastery * 100).toFixed(1)}%</span>
                </div>
                <div className="metric-row">
                  <span className="metric-name">Khả năng ghi nhớ</span>
                  <span className={`metric-val ${selectedNodeData.retentionRate < 0.7 ? 'text-decay' : 'text-mastered'}`}>
                    {(selectedNodeData.retentionRate * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="metric-row highlight">
                  <span className="metric-name">Mức hiện tại</span>
                  <span className="metric-val primary">{(selectedNodeData.mastery * 100).toFixed(1)}%</span>
                </div>

                {selectedNodeData.decayRisk && (
                  <div className="decay-warning-box">
                    <AlertTriangle size={15} />
                    <span>{timeWarpDays > 0 ? `Dự báo T+${timeWarpDays}d: Trí nhớ rơi xuống ${(selectedNodeData.retentionRate * 100).toFixed(0)}%. Cần ôn tập để bảo toàn!` : 'Trí nhớ đang giảm dưới 70%. Hệ thống khuyến nghị ôn tập sớm!'}</span>
                  </div>
                )}
              </div>

              {/* Prerequisites List */}
              <div className="prereq-section">
                <h5 className="prereq-title">Kiến thức cần biết trước</h5>
                {selectedNodeData.prereqs && selectedNodeData.prereqs.length > 0 ? (
                  <ul className="prereq-list">
                    {selectedNodeData.prereqs.map((pName, idx) => (
                      <li key={idx} className="prereq-item">
                        <ArrowRight size={13} className="prereq-arrow" />
                        <span>{pName}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="no-prereq-text">Đây là khái niệm nền tảng.</p>
                )}
              </div>

              {/* Action Buttons */}
              {evidenceLogs.filter(e => e.concept_id === selectedNodeData.id && e.mastery_after != null).slice(0, 3).map(e => (
                <div key={e.id} className="drawer-desc">
                  <strong>{e.activity} · {e.is_correct ? 'Đúng' : 'Sai'}</strong>
                  <p>{e.question_text || e.ai_feedback}</p>
                  <span className="font-mono">Nắm vững {(100 * e.mastery_before).toFixed(1)}% → {(100 * e.mastery_after).toFixed(1)}%</span>
                </div>
              ))}
              <div className="drawer-actions">
                <button 
                  className="btn btn-primary full-width"
                  onClick={() => onSelectConceptForAction(selectedNodeData.id, 'tutor')}
                >
                  <BrainCircuit size={16} />
                  <span>Học cùng gia sư AI</span>
                </button>

                <button 
                  className="btn btn-secondary full-width"
                  onClick={() => onSelectConceptForAction(selectedNodeData.id, 'quiz')}
                >
                  <CheckCircle2 size={16} />
                  <span>Luyện tập</span>
                </button>

                <button 
                  className="btn btn-accent full-width"
                  onClick={() => onSelectConceptForAction(selectedNodeData.id, 'teach-back')}
                >
                  <Sparkles size={16} />
                  <span>Giải thích lại kiến thức</span>
                </button>
              </div>
            </div>
          </aside>
        )}
      </div>


    </div>
  );
}
