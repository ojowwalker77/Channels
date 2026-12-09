import { serveSearch } from "./search-serve.ts";
import { bunSql } from "./sqlite-bun.ts";
import { useSql } from "./sqlite.ts";

useSql(bunSql);
serveSearch();
