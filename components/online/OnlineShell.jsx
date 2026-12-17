import Link from 'next/link';
import './online.css';

export default function OnlineShell({ children, guest, wide = false }) {
  return (
    <main className="online" lang="th">
      <header className="online-header">
        <Link href="/" className="online-brand">
          <span aria-hidden="true" className="online-mark">⚑</span>
          FAIRWAY CLUB
        </Link>
        {guest ? <span className="online-guest">{guest.name}</span> :
          <Link href="/game">สนามซ้อม</Link>}
      </header>
      <div className={wide ? 'online-content online-wide' : 'online-content'}>{children}</div>
    </main>
  );
}
