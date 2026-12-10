/**
 * Everything about you: edit the values, the home page updates.
 * Text fields accept simple html (<strong>, <em>, <a>) where noted.
 */

export const site = {
  // <title>, social previews
  title: 'Olivier Langelier-Mainville, Creative Developer',
  description:
    'Portfolio of Olivier Langelier-Mainville, a creative developer building websites and interactive experiences.',
  // Social preview image: a file in public/ (1200x630), ex: '/og.jpg'. `null` for none
  ogImage: null
};

export const profile = {
  name: 'Olivier Langelier-Mainville',
  // The big name across the hero on desktop
  displayName: 'Olivier-LM',
  // Logo in the nav, and the letters stacked in the hero on mobile
  initials: 'OLM',
  // The ` + ` splits it on 3 lines on mobile
  role: 'Creative developer. Designs what he builds.',
  intro: "I don't do static.",
  location: 'Montréal',
  // Time zone of the clock next to the location
  timeZone: 'America/Toronto',
  email: 'hello@example.com'
};

// Work section, the projects themselves are in src/data/projects.js
export const work = {
  title: 'Featured Projects',
  // The column labels, in order. Mobile only shows the name and index
  columns: { index: 'Index', name: 'Name', info: 'Info', media: 'Media' },
  // Under a project's media on mobile, when there's more than one
  swipeLabel: 'Swipe'
};

// The info list of a project or trial
export const projectInfo = {
  linkLabel: 'URL',
  stackLabel: 'Stack',
  yearLabel: 'Year',
  visitLabel: 'Visit'
};

// The full size view of a project's or trial's media, opened by clicking one
export const mediaViewer = {
  // Read by screen readers on each media, followed by its alt
  openLabel: 'View full size',
  closeLabel: 'Close',
  previousLabel: 'Previous',
  nextLabel: 'Next'
};

// About section
export const about = {
  // Shown small over the section, like the other section headings
  title: 'About',
  // The cells on the right half: the facts first
  factsTitle: 'In short',
  facts: [
    { label: 'Role', value: 'Front-end developer' },
    { label: 'Education', value: 'Computer science bachelor degree' },
    { label: 'School', value: 'University of Montreal' }
  ],
  // Numbered texts, a cell each
  blocks: [
    {
      title: 'Goal',
      text: 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Ut et massa mi. Aliquam in hendrerit urna. Pellentesque sit amet sapien fringilla, mattis ligula consectetur, ultrices mauris. Maecenas vitae mattis tellus. Nullam quis imperdiet augue.'
    },
    {
      title: 'Passion',
      text: 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Ut et massa mi. Aliquam in hendrerit urna. Pellentesque sit amet sapien fringilla, mattis ligula consectetur, ultrices mauris. Maecenas vitae mattis tellus. Nullam quis imperdiet augue.'
    }
  ]
};

// Capabilities (titled "What I do"), between Trials and About: a ledger row per category, its text and its tools
export const capabilities = {
  title: 'What I do',
  toolsLabel: 'Tools',
  // Under a figure that has `trials`: '+ 3 trials'
  trialsLabel: 'trials',
  figureLabel: 'In a number',
  deliverablesLabel: 'Deliverables',
  // Every claim below is backed by the code, counted in December 2026.
  // - figure.value counts client projects I built myself (where I'm the main contributor), not the ones I only
  //   did a few tickets on. The photobooths count as one: a template I built, reused for each event.
  // - figure.trials (optional) is shown smaller under it: how many of my trials (src/data/projects.js) use it too.
  items: [
    {
      title: 'Motion',
      text: 'Interfaces that respond: scroll-driven sequences, page transitions, split text and small interactions that give a site its rhythm, with smooth scrolling when the design calls for it.',
      tools: ['GSAP', 'ScrollTrigger', 'SplitText', 'Lenis', 'requestAnimationFrame'],
      figure: { value: '7', label: 'Client projects I built that animate with GSAP', trials: 3 },
      deliverables: ['Scroll sequences', 'Page transitions', 'Text animations', 'Micro-interactions']
    },
    {
      title: '3D & shaders',
      text: 'Real-time graphics in the browser: custom GLSL effects on images, video and gradients, and Three.js scenes with models, physics and particles.',
      tools: ['Three.js', 'GLSL', 'WebGL', 'Canvas 2D', 'Rapier'],
      figure: { value: '3', label: 'Client projects I built with custom shaders or 3D', trials: 6 },
      deliverables: ['Image & video effects', 'Custom shaders', 'Three.js scenes', 'Data visualizations']
    },
    {
      title: 'Accessibility',
      text: 'Expressive sites that stay usable: semantic markup, keyboard and focus handling, ARIA where HTML falls short, and animations that respect reduced motion.',
      tools: ['Semantic HTML', 'ARIA', 'Reduced motion', 'axe'],
      figure: { value: '6', label: 'Client projects I built with reduced-motion support', trials: 3 },
      deliverables: ['Keyboard navigation', 'Focus management', 'Screen reader support', 'Reduced motion']
    },
    {
      title: 'Programming',
      text: 'Clean, documented front-end code: reusable components, typed when it helps, tested when it matters, and a README that explains the decisions behind it.',
      tools: ['JavaScript', 'TypeScript', 'Node.js', 'Vite', 'Vitest', 'Playwright'],
      figure: { value: '1000+', label: 'Commits on the client projects I built' },
      deliverables: ['Component libraries', 'Tests', 'Documentation', 'Build scripts']
    },
    {
      title: 'Stack',
      text: 'The frameworks and services I ship with day to day, picked per project: static when it can be, server-rendered when it needs to be, a desktop app when it runs on a kiosk.',
      tools: [
        'Vue.js',
        'Nuxt',
        'Astro',
        'React',
        'TailwindCSS',
        'DatoCMS',
        'Storyblok',
        'GraphQL',
        'Algolia',
        'Electron',
        'Amplify',
        'Netlify'
      ],
      figure: { value: '4', label: 'Client sites I built on DatoCMS, the headless CMS I know best' },
      deliverables: ['Static sites', 'Server-rendered apps', 'Headless CMS setups', 'Search with Algolia']
    }
  ]
};

// Contact section: the email and socials side by side, the title very large on one line under them
export const contact = {
  title: 'Let’s talk',
  // Short line above the email, `null` to hide it
  status: 'Available for work',
  statusLabel: 'Status',
  emailLabel: 'Email',
  locationLabel: 'Local time',
  writeLabel: 'Write me',
  copyLabel: 'Copy',
  copiedLabel: 'Copied',
  socialsLabel: 'Socials',
  newWindowLabel: '(opens in a new window)',
  backToTop: 'Back to top'
};

// Contact links. `icon` is a file name in src/assets/icons (optional)
export const socials = [
  { label: 'LinkedIn', to: 'https://www.linkedin.com/in/your-name', icon: 'social-linkedin' },
  { label: 'Instagram', to: 'https://www.instagram.com/your-name', icon: 'social-instagram' },
  { label: 'GitHub', to: 'https://github.com/your-name' }
];

// Nav links, anchors to the sections of the home page
export const nav = [
  // From the home page: they also work from a trial's page
  { label: 'Work', to: '/#work' },
  { label: 'About', to: '/#about' },
  { label: 'Contact', to: '/#contact' }
];

// The page for a link that leads nowhere (pages/404.astro)
export const notFound = {
  title: 'Page not found',
  // Very large, in pixels
  code: '404',
  text: 'This page doesn’t exist, or not anymore. The grid is still here though.',
  homeLabel: 'Back home'
};

// A trial's page (pages/trials/[slug].astro)
export const trialPage = {
  backLabel: 'All trials',
  // The card's link on the home page, read before its title
  openLabel: 'See the trial',
  // At the bottom of a trial's page, over the next trial's name (the first one after the last)
  nextLabel: 'Next trial'
};
