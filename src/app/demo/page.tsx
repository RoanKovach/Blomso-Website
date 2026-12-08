import type { Metadata } from "next";
import { pageOG } from "@/lib/seo";
import { StormDemo } from "@/components/demo/storm-demo";

const title = "Storm demo";
const description = "Watch a storm cross a real field in 3D. A model, not a forecast.";

export const metadata: Metadata = {
  title,
  description,
  ...pageOG("/demo", title, description),
};

export default function DemoPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Watch a storm cross a field</h1>
      <p className="mt-2 mb-6 text-lg text-muted-foreground">Real terrain from public lidar. Turn the field, press Play.</p>
      <StormDemo />
    </div>
  );
}
