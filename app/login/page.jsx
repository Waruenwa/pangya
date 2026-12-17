import OnlineShell from '@/components/online/OnlineShell';
import GuestLogin from '@/components/online/GuestLogin';

export const metadata = { title: 'เข้าเล่นแบบ Guest | Fairway Club' };

export default function LoginPage() {
  return <OnlineShell><GuestLogin /></OnlineShell>;
}
