import { redirect } from 'next/navigation';

export default function Home() {
  redirect(`/r/${process.env.DEFAULT_VENUE_SLUG || 'punta-cala'}`);
}
