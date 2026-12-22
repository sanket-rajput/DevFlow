import { ConnectWidget } from './components/ConnectWidget.js';
import { Footer } from './components/Footer.js';
import { Hero } from './components/Hero.js';
import { Navbar } from './components/Navbar.js';
import { ReadinessSandbox } from './components/ReadinessSandbox.js';
import { SecurityGrid } from './components/SecurityGrid.js';

export function App() {
  return (
    <>
      <Navbar />
      <main>
        <Hero />
        <ReadinessSandbox />
        <ConnectWidget />
        <SecurityGrid />
      </main>
      <Footer />
    </>
  );
}
