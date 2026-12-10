import * as assert from "remix/assert";
import { sql } from "remix/data-table";
import { describe, it } from "remix/test";
import { testDatabase } from "../test/dependencies.ts";
import { idList } from "./id-list.ts";

describe("idList", () => {
  it("binds any number of ids as one parameter, under D1's limit of 100", async () => {
    let ids = Array.from({ length: 150 }, (_, i) => `member-${i}`);
    let statement = sql`SELECT count(*) AS n FROM ${idList(ids)}`;
    assert.equal(statement.values.length, 1);

    let db = await testDatabase();
    assert.equal((await db.exec(statement)).rows?.[0].n, 150);
  });
});
