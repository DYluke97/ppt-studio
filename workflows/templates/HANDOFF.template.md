# Context Handoff · {{ORDER_SLUG}}

> **Single Source of Truth**: This file tracks project brief, visual locks, quality rules, and exact next-stage deliverables so any AI coding agent (Claude Code, Codex, Cursor, OpenCode, Antigravity, or MCP client) can resume cleanly with zero context loss.

## 1. Project & Stage
- **Project ID**: `{{ORDER_SLUG}}`
- **Client / Owner**: `{{CLIENT_NAME}}`
- **Deck Topic**: `{{TOPIC}}`
- **Current Stage**: `{{STAGE}}` ({{STAGE_LABEL}})
- **Revision Round**: `R{{REVISION_ROUND}}`
- **Project Directory (Read/Write Directly Here)**: `{{ORDER_DIR}}`
- **Execution Workspace**: `{{WORKTREE_PATH}}`
- **Updated At**: `{{UPDATED_AT}}`

## 2. Brief & Latest Feedback
{{CLIENT_NOTES}}

## 3. Visual Lock & Anti-AI Quality Guardrails
- **Style Lock**: {{STYLE_LOCK}}
{{TEMPLATE_LOCK}}- **Theme Tokens Source**: `{{ORDER_DIR}}/{{SAMPLE_DIR}}/theme_tokens.py` (import and reuse directly in full deck and revision stages)
- **Outline & Safe-Zone Contract**: `{{ORDER_DIR}}/02_outline.md`
- **Ironclad Delivery Rules**:
{{IRON_RULES}}

## 4. Current Stage Definition of Done
{{NEXT_ACTION}}

## 5. Required Reading Checklist
{{READ_LIST}}

## 6. Stage Completion Gate Command
Run the quality gate once deliverables and 144 DPI visual previews are ready:
```bash
python "{{FLOW_SCRIPT}}" gate "{{ORDER_SLUG}}"
```
