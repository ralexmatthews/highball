import { describeRoomStore } from "./contract.ts";
import { MemoryRoomStore } from "./memory.ts";

describeRoomStore("memory", async () => new MemoryRoomStore());
