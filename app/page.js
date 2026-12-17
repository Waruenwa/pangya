import Link from 'next/link';
import OnlineShell from '@/components/online/OnlineShell';

export default function Home() {
  return (
    <OnlineShell wide>
      <section className="online-hero">
        <div>
          <h1 lang="en">Fairway<br />Club<span>.</span></h1>
          <p>ชวนเพื่อนออกรอบ แล้วแข่งกันว่าใครจบหลุมด้วยสโตรกน้อยที่สุด</p>
          <Link className="online-button" href="/login">เข้าเล่นแบบ Guest <span aria-hidden="true">↗</span></Link>
        </div>
      </section>
    </OnlineShell>
  );
}
