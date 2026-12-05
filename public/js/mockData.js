export const events = [
  {
    id: "event-001",
    title: "Lagos Tech Conference 2027",
    description:
      "A gathering of developers, technology enthusiasts and innovators exploring the future of technology.",
    city: "Lagos",
    venue: "Landmark Centre",
    startsAt: "2027-06-15T10:00:00.000Z",
    status: "published",
    tiers: [
      {
        id: "tier-001",
        name: "Regular",
        priceCents: 250000,
        capacity: 100,
        sold: 35,
      },
      {
        id: "tier-002",
        name: "VIP",
        priceCents: 500000,
        capacity: 50,
        sold: 45,
      },
    ],
  },
  {
    id: "event-002",
    title: "Frontend Developers Meetup",
    description:
      "Connect with frontend developers and learn about modern web development.",
    city: "Abuja",
    venue: "Innovation Hub",
    startsAt: "2027-07-20T12:00:00.000Z",
    status: "published",
    tiers: [
      {
        id: "tier-003",
        name: "Standard",
        priceCents: 150000,
        capacity: 80,
        sold: 20,
      },
    ],
  },
  {
    id: "event-003",
    title: "JavaScript Community Workshop",
    description:
      "A practical workshop covering JavaScript fundamentals and application development.",
    city: "Ibadan",
    venue: "Tech Space",
    startsAt: "2027-08-10T09:00:00.000Z",
    status: "published",
    tiers: [
      {
        id: "tier-004",
        name: "General Admission",
        priceCents: 100000,
        capacity: 30,
        sold: 30,
      },
    ],
  },
];

export const bookings = [];
