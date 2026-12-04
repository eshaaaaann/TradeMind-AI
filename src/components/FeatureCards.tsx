interface Feature {
  title: string
  description: string
  icon: string
}

const features: Feature[] = [
  {
    title: 'Modern Stack',
    description: 'Built with React 18, TypeScript, and Vite for lightning-fast development experience.',
    icon: '⚡'
  },
  {
    title: 'Responsive Design',
    description: 'Mobile-first approach ensuring your site looks great on all devices and screen sizes.',
    icon: '📱'
  },
  {
    title: 'Developer Friendly',
    description: 'Clean architecture, TypeScript support, and ESLint configuration for maintainable code.',
    icon: '🛠️'
  }
]

export const FeatureCards = () => {
  return (
    <section id="features" className="features">
      <div className="features-container">
        <h2>Key Features</h2>
        <div className="cards-grid">
          {features.map((feature, index) => (
            <div key={index} className="feature-card">
              <div className="card-icon">{feature.icon}</div>
              <h3>{feature.title}</h3>
              <p>{feature.description}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}