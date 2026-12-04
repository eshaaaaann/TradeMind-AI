import { NavigationBar } from './components/NavigationBar'
import { HeroSection } from './components/HeroSection'
import { FeatureCards } from './components/FeatureCards'
import './App.css'

function App() {
  return (
    <div className="app">
      <NavigationBar />
      <main>
        <HeroSection />
        <FeatureCards />
      </main>
      <footer className="footer">
        <p>&copy; 2024 MyReactWebsite. All rights reserved.</p>
      </footer>
    </div>
  )
}

export default App