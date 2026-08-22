import React, { Component, useCallback, useEffect, useState } from "react";
import {
    Alert,
    Button,
    Card,
    Collapse,
    Form,
    Input,
    Modal,
    Popconfirm,
    Select,
    Space,
    Spin,
    Tag,
    Typography,
    message,
} from "antd";
import {
    CaretRightOutlined,
    DeleteOutlined,
    PauseOutlined,
    PlayCircleOutlined,
    PlusOutlined,
    ReloadOutlined,
} from "@ant-design/icons";
import { api, errorMessage } from "../api/client";
import { useProfile } from "../profile";

type AnyRecord = Record<string, unknown>;

type BoundaryState = { error: Error | null };

class CronErrorBoundary extends Component<React.PropsWithChildren, BoundaryState> {
    state: BoundaryState = { error: null };

    static getDerivedStateFromError(error: Error): BoundaryState {
        return { error };
    }

    componentDidCatch(error: Error, info: React.ErrorInfo) {
        console.error("[CronPage] render error:", error, info);
    }

    render() {
        if (this.state.error) {
            return (
                <div className="page">
                    <Alert
                        type="error"
                        showIcon
                        message="Cron 页面渲染失败"
                        description={
                            <div>
                                <div style={{ marginBottom: 8 }}>页面已捕获异常，因此不会再显示纯白画面。</div>
                                <pre className="mono" style={{ whiteSpace: "pre-wrap", margin: 0 }}>
                                    {this.state.error.message || String(this.state.error)}
                                </pre>
                            </div>
                        }
                    />
                </div>
            );
        }
        return this.props.children;
    }
}

function safeText(value: unknown, fallback = "-"): string {
    if (value === null || value === undefined || value === "") return fallback;
    if (typeof value === "string") return value;
    if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
        return String(value);
    }
    try {
        return JSON.stringify(value);
    } catch {
        return fallback;
    }
}

function scheduleText(job: AnyRecord): string {
    const display = job.schedule_display;
    if (typeof display === "string" && display.trim()) return display;

    const schedule = job.schedule;
    if (typeof schedule === "string" && schedule.trim()) return schedule;
    if (schedule && typeof schedule === "object" && !Array.isArray(schedule)) {
        const s = schedule as AnyRecord;
        for (const key of ["display", "value", "expr", "cron", "every", "at"]) {
            const value = s[key];
            if (typeof value === "string" && value.trim()) return value;
        }
        return safeText(schedule);
    }

    return safeText(job.cron);
}

function stateText(job: AnyRecord): string {
    if (typeof job.state === "string" && job.state) return job.state;
    if (typeof job.status === "string" && job.status) return job.status;
    if (job.paused === true || job.enabled === false) return "paused";
    return "scheduled";
}

function stateColor(state: string): string {
    switch (state.toLowerCase()) {
        case "paused":
            return "orange";
        case "running":
            return "blue";
        case "error":
        case "failed":
            return "red";
        case "completed":
            return "default";
        default:
            return "green";
    }
}

function timeText(value: unknown): string {
    if (value === null || value === undefined || value === "") return "-";
    if (typeof value === "number") {
        const millis = value > 10_000_000_000 ? value : value * 1000;
        const d = new Date(millis);
        return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString();
    }
    if (typeof value === "string") {
        const d = new Date(value);
        return Number.isNaN(d.getTime()) ? value : d.toLocaleString();
    }
    return safeText(value);
}

function extractJobs(data: unknown): AnyRecord[] {
    if (Array.isArray(data)) {
        return data.filter((x): x is AnyRecord => Boolean(x) && typeof x === "object" && !Array.isArray(x));
    }
    if (!data || typeof data !== "object") return [];

    const obj = data as AnyRecord;
    if (Array.isArray(obj.jobs)) {
        return obj.jobs.filter((x): x is AnyRecord => Boolean(x) && typeof x === "object" && !Array.isArray(x));
    }

    // Some aggregating APIs may return jobs grouped by profile.
    const grouped: AnyRecord[] = [];
    for (const [profileName, value] of Object.entries(obj)) {
        if (!Array.isArray(value)) continue;
        for (const item of value) {
            if (item && typeof item === "object" && !Array.isArray(item)) {
                grouped.push({ profile: profileName, ...(item as AnyRecord) });
            }
        }
    }
    return grouped;
}

function CronPageInner() {
    const { profile } = useProfile();
    const [jobs, setJobs] = useState<AnyRecord[]>([]);
    const [rawData, setRawData] = useState<unknown>(null);
    const [loading, setLoading] = useState(false);
    const [loadError, setLoadError] = useState("");
    const [open, setOpen] = useState(false);
    const [form] = Form.useForm();
    const effectiveProfile = profile || "all";

    const load = useCallback(async () => {
        setLoading(true);
        setLoadError("");
        try {
            const response = await api.get("/admin/cron", { params: { profile: effectiveProfile } });
            setRawData(response.data);
            setJobs(extractJobs(response.data));
        } catch (error) {
            const text = errorMessage(error);
            setLoadError(text);
            setRawData(null);
            setJobs([]);
            console.error("[CronPage] load error:", error);
        } finally {
            setLoading(false);
        }
    }, [effectiveProfile]);

    useEffect(() => {
        void load();
    }, [load]);

    async function create(values: { name?: string; prompt: string; schedule: string; deliver?: string }) {
        try {
            await api.post("/admin/cron", {
                name: values.name?.trim() || "Cron Job",
                prompt: values.prompt,
                schedule: values.schedule,
                deliver: values.deliver || "local",
                profile: profile || "default",
            });
            message.success("Cron 已创建");
            setOpen(false);
            form.resetFields();
            await load();
        } catch (error) {
            message.error(errorMessage(error));
        }
    }

    function jobId(job: AnyRecord): string {
        return safeText(job.id ?? job.job_id, "");
    }

    function jobProfile(job: AnyRecord): string {
        const value = job.profile;
        return typeof value === "string" && value ? value : profile || "default";
    }

    async function action(job: AnyRecord, actionName: "pause" | "resume" | "trigger") {
        const id = jobId(job);
        if (!id) {
            message.error("该 Cron Job 没有可用的 ID");
            return;
        }
        try {
            await api.post(`/admin/cron/${encodeURIComponent(id)}/${actionName}`, null, {
                params: { profile: jobProfile(job) },
            });
            message.success(actionName === "trigger" ? "已触发运行" : actionName === "pause" ? "已暂停" : "已恢复");
            await load();
        } catch (error) {
            message.error(errorMessage(error));
        }
    }

    async function remove(job: AnyRecord) {
        const id = jobId(job);
        if (!id) {
            message.error("该 Cron Job 没有可用的 ID");
            return;
        }
        try {
            await api.delete(`/admin/cron/${encodeURIComponent(id)}`, {
                params: { profile: jobProfile(job) },
            });
            message.success("Cron 已删除");
            await load();
        } catch (error) {
            message.error(errorMessage(error));
        }
    }

    return (
        <div className="page">
            <Space style={{ width: "100%", justifyContent: "space-between" }} wrap>
                <div>
                    <Typography.Title level={2} className="page-title">
                        Cron Jobs
                    </Typography.Title>
                    <Typography.Text type="secondary">当前范围：{profile || "全部 Profiles"}</Typography.Text>
                </div>
                <Space>
                    <Button icon={<ReloadOutlined />} onClick={() => void load()}>
                        刷新
                    </Button>
                    <Button type="primary" icon={<PlusOutlined />} onClick={() => setOpen(true)}>
                        新建 Cron
                    </Button>
                </Space>
            </Space>

            {loadError ? (
                <Alert
                    type="error"
                    showIcon
                    message="Cron 数据读取失败"
                    description={loadError}
                    action={<Button onClick={() => void load()}>重试</Button>}
                    style={{ marginBottom: 16 }}
                />
            ) : null}

            <Card>
                {loading ? (
                    <div style={{ minHeight: 160, display: "grid", placeItems: "center" }}>
                        <Spin />
                    </div>
                ) : jobs.length === 0 ? (
                    <Alert
                        type="info"
                        showIcon
                        message="当前没有可显示的 Cron Job"
                        description="如果 Hermes 实际存在 Cron Job，请展开下方“原始 Cron API 响应”，我们可以按真实数据结构继续适配。"
                    />
                ) : (
                    <div style={{ overflowX: "auto" }}>
                        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 1050 }}>
                            <thead>
                                <tr>
                                    {["名称", "Schedule", "Profile", "状态", "Delivery", "下次运行", "操作"].map(
                                        (h) => (
                                            <th
                                                key={h}
                                                style={{
                                                    textAlign: "left",
                                                    padding: "12px 10px",
                                                    borderBottom: "1px solid #f0f0f0",
                                                    whiteSpace: "nowrap",
                                                }}>
                                                {h}
                                            </th>
                                        ),
                                    )}
                                </tr>
                            </thead>
                            <tbody>
                                {jobs.map((job, index) => {
                                    const id = jobId(job);
                                    const state = stateText(job);
                                    const paused =
                                        state.toLowerCase() === "paused" ||
                                        job.enabled === false ||
                                        job.paused === true;
                                    const name = safeText(job.name, id || `Job ${index + 1}`);
                                    const prompt = safeText(job.prompt, "");
                                    const deliver = Array.isArray(job.deliver)
                                        ? job.deliver
                                              .map((x) => safeText(x, ""))
                                              .filter(Boolean)
                                              .join(", ")
                                        : safeText(job.deliver, "local");
                                    return (
                                        <tr key={`${jobProfile(job)}:${id || index}`}>
                                            <td
                                                style={{
                                                    padding: "12px 10px",
                                                    borderBottom: "1px solid #f5f5f5",
                                                    verticalAlign: "top",
                                                    minWidth: 220,
                                                }}>
                                                <Typography.Text strong>{name}</Typography.Text>
                                                {prompt ? (
                                                    <div
                                                        style={{
                                                            color: "#6b7280",
                                                            fontSize: 12,
                                                            marginTop: 4,
                                                            maxWidth: 360,
                                                        }}>
                                                        {prompt}
                                                    </div>
                                                ) : null}
                                            </td>
                                            <td
                                                className="mono"
                                                style={{
                                                    padding: "12px 10px",
                                                    borderBottom: "1px solid #f5f5f5",
                                                    verticalAlign: "top",
                                                }}>
                                                {scheduleText(job)}
                                            </td>
                                            <td
                                                style={{
                                                    padding: "12px 10px",
                                                    borderBottom: "1px solid #f5f5f5",
                                                    verticalAlign: "top",
                                                }}>
                                                <Tag>{jobProfile(job)}</Tag>
                                            </td>
                                            <td
                                                style={{
                                                    padding: "12px 10px",
                                                    borderBottom: "1px solid #f5f5f5",
                                                    verticalAlign: "top",
                                                }}>
                                                <Tag color={stateColor(state)}>{state}</Tag>
                                            </td>
                                            <td
                                                style={{
                                                    padding: "12px 10px",
                                                    borderBottom: "1px solid #f5f5f5",
                                                    verticalAlign: "top",
                                                }}>
                                                {deliver}
                                            </td>
                                            <td
                                                style={{
                                                    padding: "12px 10px",
                                                    borderBottom: "1px solid #f5f5f5",
                                                    verticalAlign: "top",
                                                    whiteSpace: "nowrap",
                                                }}>
                                                {timeText(job.next_run_at ?? job.next_run)}
                                            </td>
                                            <td
                                                style={{
                                                    padding: "12px 10px",
                                                    borderBottom: "1px solid #f5f5f5",
                                                    verticalAlign: "top",
                                                }}>
                                                <Space wrap>
                                                    <Button
                                                        size="small"
                                                        icon={<CaretRightOutlined />}
                                                        onClick={() => void action(job, "trigger")}>
                                                        立即运行
                                                    </Button>
                                                    {paused ? (
                                                        <Button
                                                            size="small"
                                                            icon={<PlayCircleOutlined />}
                                                            onClick={() => void action(job, "resume")}>
                                                            恢复
                                                        </Button>
                                                    ) : (
                                                        <Button
                                                            size="small"
                                                            icon={<PauseOutlined />}
                                                            onClick={() => void action(job, "pause")}>
                                                            暂停
                                                        </Button>
                                                    )}
                                                    <Popconfirm title="确定删除？" onConfirm={() => void remove(job)}>
                                                        <Button size="small" danger icon={<DeleteOutlined />}>
                                                            删除
                                                        </Button>
                                                    </Popconfirm>
                                                </Space>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>

            <Collapse
                style={{ marginTop: 16 }}
                items={[
                    {
                        key: "raw",
                        label: "原始 Cron API 响应（诊断用）",
                        children: (
                            <pre
                                className="mono"
                                style={{
                                    whiteSpace: "pre-wrap",
                                    wordBreak: "break-word",
                                    maxHeight: 500,
                                    overflow: "auto",
                                    margin: 0,
                                }}>
                                {safeText(rawData, "尚未取得数据")}
                            </pre>
                        ),
                    },
                ]}
            />

            <Modal open={open} title="新建 Cron" footer={null} onCancel={() => setOpen(false)} destroyOnClose>
                <Form form={form} layout="vertical" onFinish={create} initialValues={{ deliver: "local" }}>
                    <Form.Item name="name" label="名称">
                        <Input placeholder="Daily briefing" />
                    </Form.Item>
                    <Form.Item name="prompt" label="Prompt" rules={[{ required: true, message: "请输入 Prompt" }]}>
                        <Input.TextArea rows={5} />
                    </Form.Item>
                    <Form.Item
                        name="schedule"
                        label="Schedule"
                        extra="支持 0 9 * * *、every 30m、every 2h、30m 等 Hermes 格式。"
                        rules={[{ required: true, message: "请输入 Schedule" }]}>
                        <Input placeholder="0 9 * * *" className="mono" />
                    </Form.Item>
                    <Form.Item name="deliver" label="Deliver">
                        <Select
                            options={[
                                { value: "local", label: "local — 仅保存本地" },
                                { value: "origin", label: "origin — 返回来源会话" },
                                { value: "telegram", label: "telegram" },
                                { value: "discord", label: "discord" },
                                { value: "slack", label: "slack" },
                            ]}
                        />
                    </Form.Item>
                    <Button type="primary" htmlType="submit" block>
                        创建
                    </Button>
                </Form>
            </Modal>
        </div>
    );
}

export default function CronPage() {
    return (
        <CronErrorBoundary>
            <CronPageInner />
        </CronErrorBoundary>
    );
}
