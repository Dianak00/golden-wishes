import {createHandler} from './catalog.mjs';
Deno.serve(createHandler((key: string) => Deno.env.get(key)));
