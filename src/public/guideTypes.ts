export interface Guide {
  slug: string;
  category: string;
  title: string;
  description: string;
  takeaway: string;
  sections: { title: string; text: string }[];
  checklist: string[];
  source?: { url: string; label: string };
  relatedSlugs?: string[];
}
