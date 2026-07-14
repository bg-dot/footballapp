// Renders a schema.org JSON-LD block. Data is app-generated (never raw user
// input), but escape "<" anyway so a stray character can't close the script tag.
export default function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data).replace(/</g, '\\u003c'),
      }}
    />
  )
}
