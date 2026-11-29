// The Node test compiler uses classic resolution; the package's browser subpath
// exports the same typed Converter as its root, with only the t-to-cn dictionaries.
declare module "opencc-js/t2cn" {
  export { Converter } from "opencc-js";
}
