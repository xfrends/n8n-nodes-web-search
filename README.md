# n8n-nodes-web-search

An n8n community node that lets AI Agents search the internet. It also works as a regular step in any workflow.

One node covers four providers, and every provider returns the same format, so you can switch without changing your prompt or the rest of the workflow.

| Provider | Good for | Needs |
| --- | --- | --- |
| [Tavily](https://tavily.com) | AI Agents: longer extracts from each page | API key |
| [Brave Search](https://brave.com/search/api/) | An independent search index | API key |
| [Serper](https://serper.dev) | Google Search results | API key |
| [SearXNG](https://docs.searxng.org) | Self-hosting, without an API key | Your own server |

## Installation

In n8n, open **Settings → Community Nodes → Install** and enter `n8n-nodes-web-search`. See the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) for other methods.

## Use it with an AI Agent

1. Add an **AI Agent** node, click **Tool** and choose **Web Search**.
2. Choose a provider and select its credential.
3. In **Query**, click the button that lets the model define the value, or enter this expression:

   ```
   {{ $fromAI('query', 'Search keywords', 'string') }}
   ```

4. Optional: let the agent also choose the type and time range. Switch each field to **Expression** and enter:

   | Field | Expression |
   | --- | --- |
   | Search Type | `{{ $fromAI('searchType', 'web or news', 'string', 'web') }}` |
   | Time Range | `{{ $fromAI('timeRange', 'any, day, week, month or year', 'string', 'any') }}` |

It helps to tell the agent when to search, for example: *"Use Web Search for anything recent or anything you are unsure about, and cite the URLs you used."*

The node returns search results, not whole pages. Search results are written by third parties, so treat them as untrusted input if your agent also has tools that can change data.

## Parameters

| Parameter | Description |
| --- | --- |
| Query | What to search for |
| Search Type | `web` or `news` |
| Time Range | Any time, or the past day, week, month or year |
| Max Results | 1 to 20, 5 by default |
| Include / Exclude Domains | Comma-separated domains |
| Country, Language | Two-letter codes, such as `ID` and `en` |
| Include Answer | Adds a short direct answer when the provider has one |
| Max Characters per Result | Cuts long snippets to save tokens, 1000 by default |

Providers differ in what they support:

- **Brave Search** has no direct answers and ignores languages it does not support, such as Indonesian.
- **Tavily** uses Country for web searches only.
- **SearXNG** uses Country only together with Language. Its results depend on the engines your server has enabled. For the past week, it searches the past month and drops results dated earlier.
- **Brave Search, Serper and SearXNG** receive domain filters as `site:` operators. The node then removes any result outside those domains, so you may get fewer than Max Results.

## Output

One item per search:

```json
{
  "query": "n8n release",
  "provider": "tavily",
  "resultCount": 1,
  "results": [
    {
      "position": 1,
      "title": "Release notes",
      "url": "https://docs.n8n.io/release-notes/",
      "snippet": "…",
      "source": "docs.n8n.io",
      "publishedDate": "2026-12-01"
    }
  ]
}
```

`answer` and `publishedDate` appear only when the provider supplies them. To get one item per result in a workflow, add a **Split Out** node on `results`.

## Credentials

- **Tavily, Brave Search, Serper:** create an API key in the provider's dashboard and paste it into the credential. Testing the Brave Search credential uses one search request.
- **SearXNG:** enter your server address, such as `https://searxng.example.com`. Enable JSON in `settings.yml`, otherwise SearXNG answers with 403:

  ```yaml
  search:
    formats:
      - html
      - json
  ```

## Development

```bash
npm install
npm test       # build and run the tests
npm run lint
npm run dev    # start n8n with this node, needs Docker or Podman
```

## License

[MIT](LICENSE)
