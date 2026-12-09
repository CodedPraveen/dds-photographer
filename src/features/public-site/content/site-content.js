const portfolioSources = [
  {
    title: "Portrait study",
    mediaUrl:
      "https://images.unsplash.com/photo-1789758612557-f7e6cf29eb4d?q=80&w=1170&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDE%3D",
    altText: "Warm-toned abstract portrait study",
    width: 900,
    height: 1200,
  },
  {
    title: "Landscape study",
    mediaUrl:
      "https://images.unsplash.com/photo-1761555687854-1ae2de2109d2?q=80&w=1170&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D",
    altText: "Mist-toned abstract landscape study",
    width: 1200,
    height: 800,
  },
  {
    title: "Architectural study",
    mediaUrl:
      "https://images.unsplash.com/photo-1682368360051-f73e87dd9106?q=80&w=1112&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D",
    altText: "Neutral geometric architectural study",
    width: 1000,
    height: 1000,
  },
  {
    title: "Editorial study",
    mediaUrl:
      "https://images.unsplash.com/photo-1796399134737-26235675c6ac?q=80&w=1170&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D",
    altText: "Deep green abstract editorial study",
    width: 900,
    height: 1350,
  },
  {
    title: "Event study",
    mediaUrl:
      "https://images.unsplash.com/photo-1796061516940-febb445bc187?q=80&w=1171&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D",
    altText: "Warm-light abstract event study",
    width: 1200,
    height: 900,
  },
  {
    title: "Commercial study",
    mediaUrl:
      "https://images.unsplash.com/photo-1793808038244-c6dced87871b?q=80&w=1170&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D",
    altText: "Cool-toned abstract commercial study",
    width: 1000,
    height: 1250,
  },
];

const portfolio = Array.from({ length: 20 }, (_, index) => {
  const source = portfolioSources[index % portfolioSources.length];
  return {
    ...source,
    id: `development-${String(index + 1).padStart(2, "0")}`,
    title: `${source.title} ${String(index + 1).padStart(2, "0")}`,
    altText: `${source.altText}, development frame ${index + 1}`,
    mediaType: "IMAGE",
    sortOrder: index + 1,
    isActive: true,
  };
});

export const publicSiteContent = Object.freeze({
  isPlaceholder: true,
  navigation: [
    { label: "Home", href: "/#home" },
    { label: "Portfolio", href: "/#portfolio" },
    { label: "About", href: "/#about" },
    { label: "Contact", href: "/contact" },
  ],
  hero: {
    image: "/placeholders/hero.svg",
    imageAlt: "Abstract mountain landscape used as temporary hero photography",
  },
  about: {
    eyebrow: "About",
    title: "Photography that keeps the story in focus.",
    body: [
      "Temporary copy: a calm, considered photography experience for moments, people, and stories worth preserving.",
      "Final biography, studio approach, and approved imagery will replace this preview content without changing the section layout.",
    ],
    image:
      "https://images.unsplash.com/photo-1796399134737-26235675c6ac?q=80&w=1170&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D",
    imageCaption: "Profile image placeholder — replace with approved portrait",
  },
  portfolio,
  services: [
    {
      title: "Wedding Photography",
      description:
        "Temporary description for considered coverage of a wedding day and its defining moments.",
      mediaUrl:
        "https://images.unsplash.com/photo-1789758612557-f7e6cf29eb4d?q=80&w=1170&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDE%3D",
      altText: "Warm abstract visual representing wedding photography",
    },
    {
      title: "Portrait Photography",
      description:
        "Temporary description for individual, couple, family, and editorial portrait sessions.",
      mediaUrl:
        "https://images.unsplash.com/photo-1761555687854-1ae2de2109d2?q=80&w=1170&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D",
      altText: "Warm abstract visual representing portrait photography",
    },
    {
      title: "Event Photography",
      description:
        "Temporary description for calm, observant coverage of personal and professional gatherings.",
      mediaUrl:
        "https://images.unsplash.com/photo-1793808038244-c6dced87871b?q=80&w=1170&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D",
      altText: "Atmospheric abstract visual representing event photography",
    },
    {
      title: "Commercial Photography",
      description:
        "Temporary description for visual work shaped around a brand, space, product, or campaign.",
      mediaUrl:
        "https://images.unsplash.com/photo-1793808038244-c6dced87871b?q=80&w=1170&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D",
      altText: "Cool abstract visual representing commercial photography",
    },
  ],
  contact: {
    eyebrow: "Contact",
    title: "Let's create something memorable.",
    description:
      "The contact details below are temporary and will be replaced with verified business information.",
    email: { label: "hello@example.com", href: "mailto:hello@example.com" },
    phone: { label: "+91 00000 00000", href: "tel:+910000000000" },
    location: "Temporary location",
  },
  socialLinks: [
    { label: "Instagram", href: "https://example.com" },
    { label: "Facebook", href: "https://example.com" },
    { label: "Behance", href: "https://example.com" },
    { label: "Pinterest", href: "https://example.com" },
  ],
});
