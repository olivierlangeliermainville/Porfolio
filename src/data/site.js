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
  // On the left half, a file in public/. `label` on the line under it, next to your name
  portrait: { src: '/me.webp', alt: 'Olivier walking down a tree-lined path, seen from behind', label: 'Portrait' },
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

// What I do, between Trials and About: a ledger row per category, its text and its tools
export const capabilities = {
  title: 'What I do',
  toolsLabel: 'Tools',
  figureLabel: 'In a number',
  deliverablesLabel: 'Deliverables',
  items: [
    {
      title: 'Motion',
      text: 'Interfaces that respond: scroll-driven sequences, page transitions and small interactions that give a site its rhythm, tuned frame by frame.',
      tools: ['GSAP', 'Motion.dev', 'Lenis', 'SplitText', 'RAF'],
      // DRAFT: a figure that sums it up, and what I make
      figure: { value: '60', label: 'Frames per second, the budget every animation is held to' },
      deliverables: ['Scroll sequences', 'Page transitions', 'Micro-interactions', 'Text animations']
    },
    {
      title: '3D & shaders',
      text: 'Real-time graphics in the browser, from custom GLSL effects on images and video to full Three.js scenes, kept light enough to run everywhere.',
      tools: ['Three.js', 'WebGL', 'GLSL', 'Canvas'],
      // DRAFT: a figure that sums it up, and what I make
      figure: { value: '16ms', label: 'Per frame, the GPU included, on a mid-range phone' },
      deliverables: ['Image & video effects', 'Three.js scenes', 'Custom shaders', 'Generative visuals']
    },
    {
      title: 'Accessibility',
      text: 'Expressive sites that everyone can use: semantic markup, keyboard and screen reader support, and every animation respecting reduced motion.',
      tools: ['WCAG 2.2', 'Semantic HTML', 'ARIA', 'Reduced motion'],
      // DRAFT: a figure that sums it up, and what I make
      figure: { value: 'AA', label: 'The WCAG 2.2 level every site ships at' },
      deliverables: ['Keyboard navigation', 'Screen reader support', 'Reduced-motion']
    },
    {
      title: 'Programming',
      text: 'Clean, documented front-end code: components that are easy to reuse, performance budgets and builds that stay fast as projects grow.',
      tools: ['JavaScript', 'TypeScript', 'Node.js', 'Vite'],
      // DRAFT: a figure that sums it up, and what I make
      figure: { value: '100', label: 'The Lighthouse score aimed for on every build' },
      deliverables: ['Component libraries', 'Performance budgets', 'Documentation']
    },
    {
      title: 'Stack',
      text: 'The frameworks and CMSs I ship with day to day, picked per project: static when it can be, server-rendered when it needs to be.',
      tools: ['Vue.js', 'Nuxt', 'Astro', 'React', 'TailwindCSS', 'DatoCMS', 'Storyblok', 'GraphQL', 'Algolia', 'Amplify', 'Netlify'],
      // DRAFT: a figure that sums it up, and what I make
      figure: { value: '8', label: 'Frameworks, CMSs and tools in rotation' },
      deliverables: ['Static sites', 'Server-rendered apps', 'Headless CMS setups', 'GraphQL APIs']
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

// A trial's page (pages/trials/[slug].astro)
export const trialPage = {
  backLabel: 'All trials',
  // The card's link on the home page, read before its title
  openLabel: 'See the trial'
};
