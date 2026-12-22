if (new URLSearchParams(location.search).get("simulacion")==="4") {
  void import("./simulation");
} else {
  void import("./main");
}
