import Image from 'next/image';

const categories = [
  ['wood', 'หัวไม้'],
  ['iron', 'เหล็ก'],
  ['wedge', 'เวดจ์'],
  ['putter', 'พัตเตอร์'],
];

export default function StarterKit() {
  return (
    <div className="online-kit">
      <Image src="/assets/characters/roi-portrait.png" alt="ROI" width={88} height={88} />
      <div>
        <strong>ROI</strong>
        <ul aria-label="ชุดอุปกรณ์เริ่มต้น">
          {categories.map(([id, label]) => (
            <li key={id}>
              <Image src={`/assets/clubs/icons/${id}.png`} width={26} height={26} alt="" />
              {label}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
