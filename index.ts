import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

const BASE_URL = "https://www.binance.com/bapi/composite/v4/friendly/pgc/feed/news/list";

const server = new Server(
  {
    name: "binance-news-mcp",
    version: "0.1.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "get_binance_news",
        description: "Get latest cryptocurrency news from Binance Feed",
        inputSchema: {
          type: "object",
          properties: {
            pageIndex: {
              type: "number",
              description: "Page index (starting from 1)",
              default: 1,
            },
            pageSize: {
              type: "number",
              description: "Number of items per page",
              default: 20,
            },
            query: {
              type: "string",
              description: "Search query or currency code (e.g., 'BTC', 'AVAX')",
            },
            category: {
              type: "string",
              enum: ["all", "market", "bitcoin", "ethereum", "regulation"],
              description: "News category (market: 11, bitcoin: 16, ethereum: 18, regulation: 10)",
              default: "all",
            },
          },
        },
      },
    ],
  };
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  if (request.params.name === "get_binance_news") {
    const pageIndex = (request.params.arguments?.pageIndex as number) || 1;
    const pageSize = (request.params.arguments?.pageSize as number) || 20;
    const queryInput = (request.params.arguments?.query as string) || "";
    const category = (request.params.arguments?.category as string) || "all";

    const tagMap: Record<string, string> = {
      all: "0",
      market: "11",
      bitcoin: "16",
      ethereum: "18",
      regulation: "10",
    };

    const tagId = tagMap[category] || "0";

    // Clean up query: uppercase and remove USDT suffix if present
    const cleanQuery = queryInput.trim().toUpperCase().replace(/USDT$/, "");

    const url = new URL(BASE_URL);
    url.searchParams.append("pageIndex", pageIndex.toString());
    url.searchParams.append("pageSize", pageSize.toString());
    url.searchParams.append("strategy", "6");
    url.searchParams.append("tagId", tagId);
    url.searchParams.append("featured", "false");

    // Note: The provided Binance API URL doesn't explicitly show a search parameter,
    // but often these internal APIs support filtering. If the API doesn't support
    // a direct query param, we'll return the general feed.

    try {
      const response = await fetch(url.toString(), {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
          "clienttype": "web",
          "lang": "en"
        }
      });

      if (!response.ok) {
        throw new Error(`Binance API error: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();

      // Transform the data to a cleaner format, using subTitle as content
      const posts = data.data?.vos || [];
      const formattedPosts = posts.map((post: any) => ({
        id: post.id,
        title: post.title,
        content: post.subTitle, // Use subTitle as content
        author: post.authorName,
        date: new Date(post.date * 1000).toISOString(),
        url: post.webLink,
      }));

      // Filter locally if cleanQuery is provided
      const filteredPosts = cleanQuery
        ? formattedPosts.filter((post: any) =>
            post.title?.toUpperCase().includes(cleanQuery) ||
            post.content?.toUpperCase().includes(cleanQuery)
          )
        : formattedPosts;

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              count: filteredPosts.length,
              posts: filteredPosts
            }, null, 2),
          },
        ],
      };
    } catch (error) {
      return {
        content: [
          {
            type: "text",
            text: `Error fetching data from Binance: ${error instanceof Error ? error.message : String(error)}`,
          },
        ],
        isError: true,
      };
    }
  }

  throw new Error(`Tool not found: ${request.params.name}`);
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Binance News MCP server running on stdio");
}

main().catch((error) => {
  console.error("Server error:", error);
  process.exit(1);
});
