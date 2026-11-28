import { ServerStatus } from './ServerStatus';
import { Wizard } from './wizard/Wizard';

export function App() {
  return (
    <main>
      <Wizard />
      <ServerStatus />
    </main>
  );
}
