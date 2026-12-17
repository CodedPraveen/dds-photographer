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

const portfolio = Array.from({ length: 8 }, (_, index) => {
  const source = portfolioSources[index % portfolioSources.length];
  return {
    ...source,
    id: `development-${String(index + 1).padStart(2, "0")}`,
    title: source.title,
    altText: source.altText,
    mediaType: "IMAGE",
    sortOrder: index + 1,
    isActive: true,
  };
});

export const publicSiteContent = Object.freeze({
  isPlaceholder: true,
  navigation: [
    { label: "Work", href: "/#work" },
    { label: "About", href: "/#about" },
    { label: "Services", href: "/#services" },
    { label: "Contact", href: "/contact" },
  ],
  hero: {
    image: "/placeholders/hero.svg",
    imageAlt: "Abstract mountain landscape used as temporary hero photography",
  },
  about: {
    eyebrow: "About",
    title: "Hi, I’m the photographer behind DDS.",
    body: [
      "I’m a photographer based in [CITY], and I’ve been photographing people for [NUMBER] years.",
      "I like real moments more than stiff poses. Before we shoot, we talk about your day and what matters to you. While we shoot, I guide you gently and give you room to be yourself.",
    ],
    image:
      "https://images.unsplash.com/photo-1796399134737-26235675c6ac?q=80&w=1170&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D",
    imageAlt: "Portrait of the DDS photographer",
  },
  portfolio,
  services: [
    {
      title: "Weddings",
      description: "The whole day, from quiet preparations to the last dance.",
      mediaUrl:
        "https://images.unsplash.com/photo-1789758612557-f7e6cf29eb4d?q=80&w=1170&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDE%3D",
      altText: "Warm abstract visual representing wedding photography",
    },
    {
      title: "Portraits",
      description: "Relaxed sessions for you, your partner or your family.",
      mediaUrl:
        "https://images.unsplash.com/photo-1761555687854-1ae2de2109d2?q=80&w=1170&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D",
      altText: "Warm abstract visual representing portrait photography",
    },
    {
      title: "Events",
      description: "Celebrations and gatherings, photographed as they happen.",
      mediaUrl:
        "https://images.unsplash.com/photo-1793808038244-c6dced87871b?q=80&w=1170&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D",
      altText: "Atmospheric abstract visual representing event photography",
    },
    {
      title: "Commercial",
      description: "Images for your brand, space or product.",
      mediaUrl:
        "https://images.unsplash.com/photo-1793808038244-c6dced87871b?q=80&w=1170&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D",
      altText: "Cool abstract visual representing commercial photography",
    },
  ],
  contact: {
    eyebrow: "Contact",
    title: "Tell me about your day.",
    description: "Tell me what you’re planning, and I’ll get back to you soon.",
    email: { label: "hello@example.com", href: "mailto:hello@example.com" },
    phone: { label: "+91 00000 00000", href: "tel:+910000000000" },
    location: "[CITY]",
  },
  socialLinks: [
    { label: "Instagram", href: "https://example.com" },
    { label: "Facebook", href: "https://example.com" },
    { label: "Behance", href: "https://example.com" },
    { label: "Pinterest", href: "https://example.com" },
  ],
});
