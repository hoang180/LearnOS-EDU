import React from 'react';
import { Handle, Position } from '@xyflow/react';

export default function ConceptNode({ data }) {
  const { name, code, slug, mastery = 0, status = 'UNLEARNED', decayRisk = false, prerequisiteGap = false, isSelected = false } = data;
  const masteryPercent = Math.round(Math.max(0, Math.min(1, mastery)) * 100);
  const state = decayRisk ? ['decay', 'Cần ôn']
    : prerequisiteGap ? ['gap', 'Thiếu nền']
    : status === 'MASTERED' || mastery >= 0.7 ? ['mastered', 'Đã vững']
    : mastery > 0.2 ? ['learning', 'Đang học']
    : ['unlearned', 'Chưa học'];

  return (
    <div className={`concept-node-container state-${state[0]} ${isSelected ? 'selected' : ''}`} title={`${name}: nắm vững ${masteryPercent}%, ${state[1]}`}>
      <Handle type="target" position={Position.Top} className="custom-handle" />
      <Handle type="source" position={Position.Bottom} className="custom-handle" />
      <div className="node-header">
        <span className="node-code">{code || slug || 'Khái niệm'}</span>
        <span className="node-status"><i aria-hidden="true" />{state[1]}</span>
      </div>
      <h4 className="node-title">{name}</h4>
      <div className="node-footer">
        <span>Mức nắm vững</span>
        <strong>{masteryPercent}%</strong>
      </div>
      <div className="progress-track"><div className="progress-fill" style={{ width: `${masteryPercent}%` }} /></div>
    </div>
  );
}
