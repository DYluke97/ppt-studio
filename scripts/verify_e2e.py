#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
End-to-End Automated Verification Suite (`scripts/verify_e2e.py`).

Tests all 4 surfaces of PPT Studio OSS:
  1. Unified Agent-First CLI (`bin/ppt-studio.py`)
  2. HTTP REST API + OpenAPI 3.1 + Bearer Token Auth + Built React SPA (`studio/`)
  3. Spec-Compliant MCP Stdio JSON-RPC 2.0 Server (`mcp/dist/index.js`)
  4. Open-Source Leakage & Cleanliness Auditor (`scripts/oss_audit.py`)
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

REPO_ROOT = Path(__file__).resolve().parents[1]
CLI_SCRIPT = REPO_ROOT / "bin" / "ppt-studio.py"
MCP_ENTRY = REPO_ROOT / "mcp" / "dist" / "index.js"
STUDIO_DIR = REPO_ROOT / "studio"
DEMO_PPTX = REPO_ROOT / "projects" / "demo-nebula-product-launch" / "03_成稿" / "demo_nebula_deck.pptx"


def _find_node() -> str:
    found = shutil.which("node")
    if found:
        return found
    raise FileNotFoundError("node not found in PATH")


def _run_cli(args: list[str]) -> dict:
    proc = subprocess.run(
        [sys.executable, str(CLI_SCRIPT), *args],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=True,
    )
    return json.loads(proc.stdout.strip())


def test_cli() -> None:
    print("[1/4] Testing Unified CLI (doctor, precheck, new, skeleton, handoff, deliver)...")
    doc = _run_cli(["doctor"])
    assert doc.get("readyForDeckBuild") is True, f"doctor failed: {doc}"

    pc = _run_cli(["precheck", str(DEMO_PPTX)])
    assert pc.get("ok") is True and pc.get("exitCode") == 0, f"demo precheck failed: {pc}"

    slug_hint = "tmp-e2e-smoke"
    actual_dir: Path | None = None
    # Clean any stale smoke dir
    for old in (REPO_ROOT / "projects").glob(f"*{slug_hint}*"):
        shutil.rmtree(old, ignore_errors=True)

    try:
        created = _run_cli(
            [
                "new",
                "--client",
                "SmokeCorp",
                "--topic",
                "自动化验证汇报",
                "--slug",
                slug_hint,
                "--brief",
                "验证 CLI 全阶段状态流转",
                "--runner",
                "manual",
                "--json",
            ]
        )
        assert created.get("ok") is True and slug_hint in str(created.get("slug", "")), f"Unexpected new output: {created}"
        slug = created["slug"]
        actual_dir = Path(created["orderDir"])

        skel = {
            "version": 1,
            "title": "自动化验证汇报",
            "storyline": "封面定调 -> 核心指标 -> 结论收束",
            "selectedSamplePages": [1, 2],
            "slides": [
                {
                    "page": 1,
                    "section": "封面",
                    "pageType": "封面页",
                    "title": "自动化验证通过",
                    "summary": "测试封面",
                    "points": ["测试点一"],
                    "visualIdea": "瑞士分割封面",
                    "tone": "dark",
                },
                {
                    "page": 2,
                    "section": "指标",
                    "pageType": "数据图表页",
                    "title": "核心指标稳步提升",
                    "summary": "测试内页",
                    "points": ["增速 +35%"],
                    "visualIdea": "原生柱状图",
                    "tone": "light",
                },
            ],
        }
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as tf:
            json.dump(skel, tf, ensure_ascii=False)
            skel_path = Path(tf.name)
        try:
            sk_res = _run_cli(["skeleton", slug, "--set-file", str(skel_path)])
            assert sk_res.get("ok") is True and sk_res.get("stage") == "S1B_WAIT_SKELETON_APPROVAL"
        finally:
            skel_path.unlink(missing_ok=True)

        ho_res = _run_cli(["handoff", slug, "--stage", "sample", "--sample-pages", "1,2"])
        assert ho_res.get("ok") is True and ho_res.get("stage") == "S2_P1P2_SAMPLE"

        del_res = _run_cli(["deliver", slug])
        assert del_res.get("ok") is True and del_res.get("stage") == "S7_DELIVERED"

        # Also test Visual Design dual-workspace flow (stored under design_projects/, skips skeleton)
        design_slug_hint = "tmp-e2e-design-smoke"
        design_dir: Path | None = None
        for old in (REPO_ROOT / "design_projects").glob(f"*{design_slug_hint}*"):
            shutil.rmtree(old, ignore_errors=True)
        try:
            d_created = _run_cli(
                [
                    "new",
                    "--type",
                    "design",
                    "--design-category",
                    "海报主视觉",
                    "--design-spec",
                    "竖版 3:4 · 300DPI CMYK + 3mm出血",
                    "--toolkits",
                    "ui-react-bits,ui-cult-ui",
                    "--client",
                    "SmokeBrand",
                    "--topic",
                    "春季新品主视觉海报",
                    "--slug",
                    design_slug_hint,
                    "--runner",
                    "manual",
                    "--json",
                ]
            )
            assert d_created.get("ok") is True
            d_slug = d_created["slug"]
            design_dir = Path(d_created["orderDir"])
            assert "design_projects" in str(design_dir)
            assert d_created["order"]["stage"] == "S2_P1P2_SAMPLE"
            assert d_created["order"]["project_type"] == "design"
            d_del = _run_cli(["deliver", d_slug])
            assert d_del.get("ok") is True and d_del.get("stage") == "S7_DELIVERED"
        finally:
            if design_dir and design_dir.exists():
                shutil.rmtree(design_dir, ignore_errors=True)

        # Test 6-site Toolkit Router CLI
        tk_res = _run_cli(["toolkits", "--query", "液态金属 纹理卡片", "--target", "ppt", "--top", "4"])
        assert tk_res.get("ok") is True and len(tk_res.get("hits", [])) >= 2
        print("  [PASS] CLI full PPT + Visual Design + Toolkits lifecycles verified.")
    finally:
        if actual_dir and actual_dir.exists():
            shutil.rmtree(actual_dir, ignore_errors=True)


def _http_req(url: str, *, method: str = "GET", headers: dict[str, str] | None = None, body: dict | None = None) -> tuple[int, str]:
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req_headers = dict(headers or {})
    if data is not None:
        req_headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            return resp.status, resp.read().decode("utf-8")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", errors="ignore")


def test_http_api() -> None:
    print("[2/4] Testing HTTP REST API + OpenAPI 3.1 + Bearer Auth + SPA on temp port 4841...")
    node = _find_node()
    tsx_bin = STUDIO_DIR / "node_modules" / "tsx" / "dist" / "cli.mjs"
    assert tsx_bin.exists(), f"tsx CLI not found at {tsx_bin}"

    port = 4841
    token = "e2e-verify-bearer-token"
    env = dict(os.environ)
    env["PPT_STUDIO_PORT"] = str(port)
    env["PPT_STUDIO_HOST"] = "127.0.0.1"
    env["PPT_STUDIO_API_TOKEN"] = token
    env["PPT_STUDIO_ROOT"] = str(REPO_ROOT)

    proc = subprocess.Popen(
        [node, str(tsx_bin), "server/index.ts"],
        cwd=str(STUDIO_DIR),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
    )
    base = f"http://127.0.0.1:{port}"
    try:
        # Wait for health endpoint
        ready = False
        for _ in range(30):
            try:
                code, body = _http_req(f"{base}/api/health")
                if code == 200:
                    health = json.loads(body)
                    assert health.get("ok") is True
                    assert health.get("authEnabled") is True
                    assert health.get("clientBuilt") is True
                    ready = True
                    break
            except Exception:
                time.sleep(0.35)
        assert ready, "Studio HTTP server failed to start within timeout"

        # OpenAPI spec (public)
        code, body = _http_req(f"{base}/api/openapi.json")
        assert code == 200
        spec = json.loads(body)
        assert spec.get("openapi") == "3.1.0"
        assert "/api/orders" in spec.get("paths", {})

        # Unauthorized check (must return 401 when token omitted)
        code, _ = _http_req(f"{base}/api/orders")
        assert code == 401, f"Expected 401 without Bearer token, got {code}"

        auth_headers = {"Authorization": f"Bearer {token}"}

        # Authorized /api/orders
        code, body = _http_req(f"{base}/api/orders", headers=auth_headers)
        assert code == 200
        orders_data = json.loads(body)
        all_slugs = [o["slug"] for o in orders_data.get("orders", []) + orders_data.get("archivedProjects", [])]
        assert "demo-nebula-product-launch" in all_slugs, f"Demo deck missing in /api/orders: {all_slugs}"

        # Authorized /api/runners
        code, body = _http_req(f"{base}/api/runners", headers=auth_headers)
        assert code == 200
        runner_modes = {r["mode"] for r in json.loads(body).get("runners", [])}
        assert runner_modes == {"manual", "cli-agent", "direct-api", "orca"}

        # Authorized /api/templates & NL match
        code, body = _http_req(f"{base}/api/templates", headers=auth_headers)
        assert code == 200
        tpls = json.loads(body).get("templates", [])
        assert len(tpls) >= 15, f"Expected >= 15 built-in templates/skins/kits/fonts, got {len(tpls)}"

        code, body = _http_req(
            f"{base}/api/templates/match",
            method="POST",
            headers=auth_headers,
            body={"query": "AI 科技产品发布 瑞士精密蓝白"},
        )
        assert code == 200
        match_data = json.loads(body)
        assert match_data["recommendedCombo"]["stylePreset"]["id"] == "style:swiss_precision"

        # Authorized /api/toolkits & /api/toolkits/route
        code, body = _http_req(f"{base}/api/toolkits", headers=auth_headers)
        assert code == 200
        toolkits = json.loads(body).get("toolkits", [])
        ui_sites = [t for t in toolkits if t.get("category") == "ui_site"]
        assert len(ui_sites) == 6, f"Expected 6 independent UI design sites, got {len(ui_sites)}"

        code, body = _http_req(
            f"{base}/api/toolkits/route",
            method="POST",
            headers=auth_headers,
            body={"query": "液态金属", "target": "ppt"},
        )
        assert code == 200
        route_data = json.loads(body)
        assert len(route_data.get("hits", [])) >= 1

        # Built React SPA root
        code, html = _http_req(f"{base}/")
        assert code == 200 and 'id="root"' in html
        print("  [PASS] HTTP REST API, OpenAPI 3.1, Bearer Auth, Runner Adapters, and SPA verified.")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()


def test_mcp_stdio() -> None:
    print("[3/4] Testing MCP Stdio JSON-RPC 2.0 Server (initialize, tools/list, tools/call)...")
    node = _find_node()
    assert MCP_ENTRY.exists(), f"MCP dist not built: {MCP_ENTRY}"

    requests = [
        {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2024-11-05"}},
        {"jsonrpc": "2.0", "method": "notifications/initialized"},
        {"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}},
        {"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "ppt_list_projects", "arguments": {"includeArchived": True}}},
        {"jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": {"name": "design_route_toolkits", "arguments": {"query": "液态金属", "target": "ppt", "top": 3}}},
    ]
    stdin_payload = "\n".join(json.dumps(r) for r in requests) + "\n"

    env = dict(os.environ)
    env["PPT_STUDIO_API_URL"] = "http://127.0.0.1:19999"  # Force CLI fallback test
    env["PPT_STUDIO_ROOT"] = str(REPO_ROOT)

    proc = subprocess.run(
        [node, str(MCP_ENTRY)],
        input=stdin_payload,
        cwd=str(REPO_ROOT),
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=25,
        check=True,
    )
    responses = [json.loads(line) for line in proc.stdout.splitlines() if line.strip()]
    by_id = {r.get("id"): r for r in responses}

    init_res = by_id[1]["result"]
    assert init_res["serverInfo"]["name"] == "design-studio-mcp"

    tools = by_id[2]["result"]["tools"]
    tool_names = {t["name"] for t in tools}
    assert len(tool_names) == 9, f"Expected 9 MCP tools, got {tool_names}"
    assert "ppt_list_projects" in tool_names and "design_route_toolkits" in tool_names

    call_res = by_id[3]["result"]
    assert call_res.get("isError") is False
    text_out = call_res["content"][0]["text"]
    assert "demo-nebula-product-launch" in text_out, f"MCP ppt_list_projects missing demo: {text_out}"

    tk_call = by_id[4]["result"]
    assert tk_call.get("isError") is False
    tk_out = tk_call["content"][0]["text"]
    assert "metal" in tk_out.lower(), f"MCP design_route_toolkits missing metal hit: {tk_out}"
    print("  [PASS] MCP Stdio JSON-RPC 2.0 protocol & 9 tools verified.")


def test_oss_audit() -> None:
    print("[4/4] Running OSS Leakage & Cleanliness Audit...")
    proc = subprocess.run(
        [sys.executable, str(REPO_ROOT / "scripts" / "oss_audit.py")],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    assert proc.returncode == 0, f"OSS audit failed:\n{proc.stdout}\n{proc.stderr}"
    print(f"  [PASS] {proc.stdout.strip().splitlines()[-1]}")


def main() -> int:
    test_cli()
    test_http_api()
    test_mcp_stdio()
    test_oss_audit()
    print("\nALL E2E CHECKS PASSED (CLI + REST/OpenAPI/Auth + MCP Stdio + OSS Audit).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
