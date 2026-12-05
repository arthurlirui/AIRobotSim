import { getMetadata } from "@/lib/content";

export async function GET() {
  return Response.json(getMetadata());
}
