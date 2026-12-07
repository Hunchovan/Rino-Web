import Rino from "../../site/rino";

export default async function Page({ params }) {
  const { route = [] } = await params;
  return <Rino route={route} />;
}
