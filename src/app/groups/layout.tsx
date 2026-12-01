import type { Metadata } from "next";

// Every /groups/* page holds user data (the link is the only access control),
// so none is indexed or followed. Set here once; the pages set only their
// title, and metadata merges by key (generate-metadata.md › Merging).
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function GroupsLayout({ children }: LayoutProps<"/groups">) {
  return children;
}
