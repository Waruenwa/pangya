import { GOLFERS } from '@/game/config/golferVisual';
import './GolferPicker.css';

export default function GolferPicker({ onSelect }) {
  return (
    <main className="golferPicker" lang="th">
      <div>
        <p>FAIRWAY CLUB</p>
        <h1>เลือกตัวละคร</h1>
        <div className="golferChoices">
          {GOLFERS.map(golfer => (
            <button key={golfer.id} type="button" onClick={() => onSelect(golfer)}>
              <span className="golferFace" data-golfer={golfer.id} />
              <strong>{golfer.name}</strong>
              <span>{golfer.label}</span>
            </button>
          ))}
        </div>
      </div>
    </main>
  );
}
