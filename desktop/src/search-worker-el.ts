import { serveSearch } from "./search-serve.ts";
import { nodeSql } from "./sqlite-node.ts";
import { useSql } from "./sqlite.ts";

useSql(nodeSql);
serveSearch();
