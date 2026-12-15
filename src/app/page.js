import HomeClient from './HomeClient';
import HomeGuide from './HomeGuide';

/** Home: client UI (search, state list, store browser) with the server-rendered national guide inside. */
export default function Home() {
  return <HomeClient guide={<HomeGuide />} />;
}
