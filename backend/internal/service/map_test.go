package service

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/woliubang256/wmind/backend/internal/domain"
	"github.com/woliubang256/wmind/backend/internal/pkg/apperr"
)

// fakeMapRepo 是内存版导图仓储。
//
// 只实现测试真正走到的方法，其余由内嵌的 nil 接口提供——被调用即 panic，
// 比返回零值更能暴露「测试走到了预期之外的分支」。
type fakeMapRepo struct {
	domain.MapRepo

	mu     sync.Mutex
	nextID int64
	rows   []*domain.Map

	// lastPattern 记录搜索时收到的 LIKE 模式，用来断言通配符转义。
	lastPattern string
}

func newFakeMapRepo() *fakeMapRepo { return &fakeMapRepo{} }

func (r *fakeMapRepo) clone(m *domain.Map) *domain.Map {
	copied := *m
	copied.Document = append([]byte(nil), m.Document...)
	return &copied
}

// ListChangedSince 是增量同步用的查询：返回 since 之后变化的行（含回收站）。
func (r *fakeMapRepo) ListChangedSince(_ context.Context, ownerID int64, since time.Time) ([]*domain.Map, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	var out []*domain.Map
	for _, row := range r.rows {
		if row.OwnerID != ownerID || !row.UpdatedAt.After(since) {
			continue
		}
		copied := *row
		out = append(out, &copied)
	}
	return out, nil
}

func (r *fakeMapRepo) find(uid string, ownerID int64, includeDeleted bool) *domain.Map {
	for _, row := range r.rows {
		if row.UID != uid || row.OwnerID != ownerID {
			continue
		}
		if !includeDeleted && row.DeletedAt != nil {
			return nil
		}
		return row
	}
	return nil
}

func (r *fakeMapRepo) Create(_ context.Context, in domain.CreateMapInput) (*domain.Map, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.nextID++
	row := &domain.Map{
		ID: r.nextID, UID: in.UID, OwnerID: in.OwnerID, Title: in.Title,
		Document: append([]byte(nil), in.Document...), Version: 1,
		NodeCount: in.NodeCount, SizeBytes: in.SizeBytes,
		CreatedAt: in.Now, UpdatedAt: in.Now,
	}
	r.rows = append(r.rows, row)
	return r.clone(row), nil
}

func (r *fakeMapRepo) GetByUID(_ context.Context, uid string, ownerID int64) (*domain.Map, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	row := r.find(uid, ownerID, false)
	if row == nil {
		return nil, domain.ErrNotFound
	}
	return r.clone(row), nil
}

func (r *fakeMapRepo) UpdateWithVersion(_ context.Context, in domain.UpdateMapInput) (*domain.Map, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	row := r.find(in.UID, in.OwnerID, false)
	if row == nil {
		return nil, domain.ErrNotFound
	}
	if row.Version != in.ExpectedVersion {
		return nil, domain.ErrVersionConflict
	}
	row.Title = in.Title
	row.Document = append([]byte(nil), in.Document...)
	row.NodeCount = in.NodeCount
	row.SizeBytes = in.SizeBytes
	if !in.ViewOnly {
		row.Version++
		row.UpdatedAt = in.Now
	}
	return r.clone(row), nil
}

func (r *fakeMapRepo) UpdateMeta(_ context.Context, uid string, ownerID int64, title string, now time.Time) (*domain.Map, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	row := r.find(uid, ownerID, false)
	if row == nil {
		return nil, domain.ErrNotFound
	}
	row.Title = title
	row.UpdatedAt = now
	return r.clone(row), nil
}

func (r *fakeMapRepo) CountByOwner(_ context.Context, ownerID int64) (int64, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	var count int64
	for _, row := range r.rows {
		if row.OwnerID == ownerID && row.DeletedAt == nil {
			count++
		}
	}
	return count, nil
}

func (r *fakeMapRepo) ListByOwner(_ context.Context, ownerID int64, _ domain.MapSort, _ domain.Page) ([]*domain.Map, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := make([]*domain.Map, 0)
	for _, row := range r.rows {
		if row.OwnerID == ownerID && row.DeletedAt == nil {
			out = append(out, r.clone(row))
		}
	}
	return out, nil
}

func (r *fakeMapRepo) SearchByTitle(_ context.Context, ownerID int64, pattern string, _ domain.MapSort, _ domain.Page) ([]*domain.Map, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.lastPattern = pattern
	out := make([]*domain.Map, 0)
	for _, row := range r.rows {
		if row.OwnerID == ownerID && row.DeletedAt == nil {
			out = append(out, r.clone(row))
		}
	}
	return out, nil
}

func (r *fakeMapRepo) ListAllIncludingDeleted(_ context.Context, ownerID int64) ([]*domain.Map, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := make([]*domain.Map, 0)
	for _, row := range r.rows {
		if row.OwnerID == ownerID {
			out = append(out, r.clone(row))
		}
	}
	return out, nil
}

func (r *fakeMapRepo) CountByTitle(_ context.Context, _ int64, _ string) (int64, error) {
	return 0, nil
}

func (r *fakeMapRepo) SoftDelete(_ context.Context, uid string, ownerID int64, now time.Time) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	row := r.find(uid, ownerID, false)
	if row == nil {
		return domain.ErrNotFound
	}
	row.DeletedAt = &now
	return nil
}

func (r *fakeMapRepo) Restore(_ context.Context, uid string, ownerID int64, now time.Time) (*domain.Map, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	row := r.find(uid, ownerID, true)
	if row == nil || row.DeletedAt == nil {
		return nil, domain.ErrNotFound
	}
	row.DeletedAt = nil
	row.UpdatedAt = now
	return r.clone(row), nil
}

func (r *fakeMapRepo) HardDelete(_ context.Context, uid string, ownerID int64) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for i, row := range r.rows {
		if row.UID == uid && row.OwnerID == ownerID {
			r.rows = append(r.rows[:i], r.rows[i+1:]...)
			return nil
		}
	}
	return domain.ErrNotFound
}

func (r *fakeMapRepo) ListTrashed(_ context.Context, ownerID int64, _ domain.Page) ([]*domain.Map, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := make([]*domain.Map, 0)
	for _, row := range r.rows {
		if row.OwnerID == ownerID && row.DeletedAt != nil {
			out = append(out, r.clone(row))
		}
	}
	return out, nil
}

func (r *fakeMapRepo) CountTrashed(_ context.Context, ownerID int64) (int64, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	var count int64
	for _, row := range r.rows {
		if row.OwnerID == ownerID && row.DeletedAt != nil {
			count++
		}
	}
	return count, nil
}

func (r *fakeMapRepo) HardDeleteTrashed(_ context.Context, ownerID int64) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	kept := r.rows[:0]
	for _, row := range r.rows {
		if row.OwnerID != ownerID || row.DeletedAt == nil {
			kept = append(kept, row)
		}
	}
	r.rows = kept
	return nil
}

// fakeLimits 是固定的站点限制。
type fakeLimits struct{ mapsPerUser int }

func (l fakeLimits) MapsPerUser() int { return l.mapsPerUser }

func newMapService(t *testing.T, limits MapLimits) (*MapService, *fakeMapRepo) {
	t.Helper()
	repo := newFakeMapRepo()
	svc, err := NewMapService(MapServiceConfig{
		Maps: repo, Limits: limits, Now: func() time.Time { return time.Unix(1_700_000_000, 0).UTC() },
	})
	if err != nil {
		t.Fatalf("NewMapService: %v", err)
	}
	return svc, repo
}

// validDoc 造一份最小可用的 .wmind 文档，节点数为 1 + 2 = 3。
func validDoc(t *testing.T, title string) []byte {
	t.Helper()
	doc := map[string]any{
		"format": "wmind", "formatVersion": "1.0", "id": "doc-1", "title": title,
		"sheets": []any{map[string]any{
			"id": "sh-1",
			"rootTopic": map[string]any{
				"id": "root", "title": "中心",
				"children": map[string]any{"attached": []any{
					map[string]any{"id": "a", "title": "A"},
					map[string]any{"id": "b", "title": "B"},
				}},
			},
		}},
	}
	raw, err := json.Marshal(doc)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	return raw
}

func codeOf(t *testing.T, err error) apperr.Code {
	t.Helper()
	appErr := apperr.From(err)
	if appErr == nil {
		t.Fatalf("期望 AppError，实际 %v", err)
	}
	return appErr.Code
}

func TestCreateCountsNodesAndDefaultsTitle(t *testing.T) {
	svc, _ := newMapService(t, nil)

	created, err := svc.Create(context.Background(), 1, CreateMapInput{Title: "  ", Document: validDoc(t, "x")})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	if created.Title != domain.DefaultMapTitle {
		t.Errorf("空标题应该回落到默认值，得到 %q", created.Title)
	}
	if created.NodeCount != 3 {
		t.Errorf("节点数 = %d，期望 3", created.NodeCount)
	}
	if created.Version != 1 {
		t.Errorf("新导图版本应为 1，得到 %d", created.Version)
	}
}

func TestCreateRejectsInvalidDocuments(t *testing.T) {
	svc, _ := newMapService(t, nil)

	cases := []struct {
		name string
		doc  string
	}{
		{"不是 JSON", `{`},
		{"format 不对", `{"format":"xmind","sheets":[{"rootTopic":{"id":"r","title":"t"}}]}`},
		{"没有画布", `{"format":"wmind","sheets":[]}`},
		{"没有中心主题", `{"format":"wmind","sheets":[{"rootTopic":null}]}`},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := svc.Create(context.Background(), 1, CreateMapInput{Document: []byte(tc.doc)})
			if code := codeOf(t, err); code != apperr.CodeDocumentInvalid {
				t.Errorf("code = %s，期望 %s", code, apperr.CodeDocumentInvalid)
			}
		})
	}
}

func TestCreateEnforcesMapLimit(t *testing.T) {
	svc, _ := newMapService(t, fakeLimits{mapsPerUser: 1})

	if _, err := svc.Create(context.Background(), 1, CreateMapInput{Document: validDoc(t, "a")}); err != nil {
		t.Fatalf("第一次创建应该成功: %v", err)
	}
	_, err := svc.Create(context.Background(), 1, CreateMapInput{Document: validDoc(t, "b")})
	if code := codeOf(t, err); code != apperr.CodeMapLimitReached {
		t.Errorf("code = %s，期望 %s", code, apperr.CodeMapLimitReached)
	}

	// 上限 0 表示不限制。
	unlimited, _ := newMapService(t, fakeLimits{mapsPerUser: 0})
	for i := 0; i < 3; i++ {
		if _, err := unlimited.Create(context.Background(), 1, CreateMapInput{Document: validDoc(t, "x")}); err != nil {
			t.Fatalf("不限量时第 %d 次创建失败: %v", i+1, err)
		}
	}
}

func TestCreateRejectsOversizedDocument(t *testing.T) {
	repo := newFakeMapRepo()
	svc, err := NewMapService(MapServiceConfig{Maps: repo, MaxDocumentBytes: 16})
	if err != nil {
		t.Fatalf("NewMapService: %v", err)
	}
	_, createErr := svc.Create(context.Background(), 1, CreateMapInput{Document: validDoc(t, "x")})
	if code := codeOf(t, createErr); code != apperr.CodeDocumentTooLarge {
		t.Errorf("code = %s，期望 %s", code, apperr.CodeDocumentTooLarge)
	}
}

func TestSaveVersionConflictReportsCurrentVersion(t *testing.T) {
	svc, _ := newMapService(t, nil)
	created, err := svc.Create(context.Background(), 1, CreateMapInput{Title: "图", Document: validDoc(t, "图")})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}

	// 先正常保存一次，把服务端版本推到 2。
	if _, err := svc.Save(context.Background(), created.UID, 1, SaveMapInput{
		Version: created.Version, Title: "图 v2", Document: validDoc(t, "图 v2"),
	}); err != nil {
		t.Fatalf("Save: %v", err)
	}

	// 拿旧版本再存一次 → 冲突，且 details 里要有当前版本。
	_, err = svc.Save(context.Background(), created.UID, 1, SaveMapInput{
		Version: created.Version, Title: "图", Document: validDoc(t, "图"),
	})
	appErr := apperr.From(err)
	if appErr == nil || appErr.Code != apperr.CodeMapVersionConflict {
		t.Fatalf("期望 MAP_VERSION_CONFLICT，得到 %v", err)
	}
	if got := appErr.Details["currentVersion"]; got != 2 {
		t.Errorf("details.currentVersion = %v，期望 2", got)
	}
}

func TestSaveViewPreservesContentTimestamp(t *testing.T) {
	svc, _ := newMapService(t, nil)
	ctx := t.Context()
	document := validDoc(t, "图")
	created, err := svc.Create(ctx, 1, CreateMapInput{Title: "图", Document: document})
	if err != nil {
		t.Fatal(err)
	}
	later := created.UpdatedAt.Add(time.Hour)
	svc.now = func() time.Time { return later }
	saved, err := svc.Save(ctx, created.UID, 1, SaveMapInput{
		Version: created.Version, Title: created.Title, ViewOnly: true,
		Document: []byte(`{"viewState":{"activeSheetId":"sh-1"}}`),
	})
	if err != nil || saved.Version != created.Version || !saved.UpdatedAt.Equal(created.UpdatedAt) {
		t.Fatalf("view changed content metadata: %+v, %v", saved, err)
	}
	edited, err := svc.Save(ctx, created.UID, 1, SaveMapInput{
		Version: created.Version, Title: created.Title, Document: validDoc(t, "内容已修改"),
	})
	if err != nil || edited.Version != created.Version+1 || !edited.UpdatedAt.Equal(later) {
		t.Fatalf("edit failed to advance content metadata: %+v, %v", edited, err)
	}
}

func TestSaveAndGetAreOwnerScoped(t *testing.T) {
	svc, _ := newMapService(t, nil)
	created, err := svc.Create(context.Background(), 1, CreateMapInput{Document: validDoc(t, "私有")})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}

	_, err = svc.Get(context.Background(), created.UID, 2)
	if code := codeOf(t, err); code != apperr.CodeMapNotFound {
		t.Errorf("跨用户读取 code = %s，期望 %s", code, apperr.CodeMapNotFound)
	}
	if _, err := svc.Get(context.Background(), created.UID, 1); err != nil {
		t.Errorf("属主读取失败: %v", err)
	}
}

func TestDuplicateAppendsSuffixAndClampsTitle(t *testing.T) {
	svc, _ := newMapService(t, nil)

	short, err := svc.Create(context.Background(), 1, CreateMapInput{Title: "产品规划", Document: validDoc(t, "x")})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	copied, err := svc.Duplicate(context.Background(), short.UID, 1)
	if err != nil {
		t.Fatalf("Duplicate: %v", err)
	}
	if copied.Title != "产品规划 - 副本" {
		t.Errorf("副本标题 = %q", copied.Title)
	}
	if copied.UID == short.UID {
		t.Error("副本必须换新 uid")
	}

	long := strings.Repeat("长", maxMapTitleRunes)
	source, err := svc.Create(context.Background(), 1, CreateMapInput{Title: long, Document: validDoc(t, "x")})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	copied, err = svc.Duplicate(context.Background(), source.UID, 1)
	if err != nil {
		t.Fatalf("Duplicate: %v", err)
	}
	if runes := len([]rune(copied.Title)); runes > maxMapTitleRunes {
		t.Errorf("副本标题 %d 字，超过上限 %d", runes, maxMapTitleRunes)
	}
}

func TestListSearchMatchesTitleAndContentLiterally(t *testing.T) {
	svc, _ := newMapService(t, nil)
	ctx := context.Background()

	richDoc, err := json.Marshal(map[string]any{
		"format": "wmind", "formatVersion": "1.0", "id": "doc-rich", "title": "架构纪要",
		"sheets": []any{map[string]any{
			"id": "sh-1", "title": "主画布",
			"rootTopic": map[string]any{
				"id": "root", "title": "架构纪要",
				"style": map[string]any{"fontFamily": "sans", "shape": "rounded-rect"},
				"children": map[string]any{"attached": []any{
					map[string]any{
						"id": "n1", "title": "灰度发布 Checklist",
						"labels": []string{"P0紧急"},
						"notes":  map[string]any{"plain": "完成率 100%_a\\b 校验", "html": ""},
						"content": map[string]any{
							"attachments": []any{map[string]any{"id": "f1", "name": "a.bin", "data": "SElEREVOX0JBU0U2NA==", "bytes": 12, "kind": "file"}},
						},
					},
				}},
			},
			"floatingTopics": []any{
				map[string]any{"id": "fl1", "title": "独立自由主题备忘"},
			},
			"summaries": []any{
				map[string]any{"id": "s1", "topicId": "root", "range": []string{"n1"}, "title": "阶段汇总"},
			},
		}},
	})
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	other, err := svc.Create(ctx, 1, CreateMapInput{Title: "普通笔记", Document: validDoc(t, "普通笔记")})
	if err != nil {
		t.Fatalf("Create other: %v", err)
	}
	rich, err := svc.Create(ctx, 1, CreateMapInput{Title: "架构纪要", Document: richDoc})
	if err != nil {
		t.Fatalf("Create rich: %v", err)
	}
	// 回收站中的导图不应出现在搜索结果中
	trashed, err := svc.Create(ctx, 1, CreateMapInput{Title: "灰度废弃", Document: validDoc(t, "灰度废弃")})
	if err != nil {
		t.Fatalf("Create trashed: %v", err)
	}
	if err := svc.Delete(ctx, trashed.UID, 1); err != nil {
		t.Fatalf("Delete trashed: %v", err)
	}
	// 其他用户的导图不可被搜到
	if _, err := svc.Create(ctx, 2, CreateMapInput{Title: "别人家的灰度", Document: validDoc(t, "别人家的灰度")}); err != nil {
		t.Fatalf("Create user2: %v", err)
	}

	// 1. 节点标题命中（大小写不敏感）且返回匹配片段
	items, total, err := svc.List(ctx, 1, "checklist", domain.MapSortUpdated, 1, 20)
	if err != nil || total != 1 || len(items) != 1 || items[0].UID != rich.UID {
		t.Fatalf("节点标题搜索 = (%d, %d, %v)", len(items), total, err)
	}
	if !strings.Contains(items[0].MatchSnippet, "Checklist") {
		t.Errorf("MatchSnippet = %q，期望包含 Checklist", items[0].MatchSnippet)
	}

	// 2. 特殊字符字面匹配，不把 % / _ 当通配符
	items, total, err = svc.List(ctx, 1, "100%_a\\b", domain.MapSortUpdated, 1, 20)
	if err != nil || total != 1 || items[0].UID != rich.UID {
		t.Fatalf("特殊字符备注搜索 = (%d, %d, %v)", len(items), total, err)
	}
	if items, total, err := svc.List(ctx, 1, "100%", domain.MapSortUpdated, 1, 20); err != nil || total != 1 || items[0].UID != rich.UID {
		t.Fatalf("字面百分号搜索 = (%d, %d, %v)", len(items), total, err)
	}

	// 3. 标签、自由主题、概要均可命中
	for _, kw := range []string{"P0紧急", "独立自由主题", "阶段汇总"} {
		got, count, err := svc.List(ctx, 1, kw, domain.MapSortUpdated, 1, 20)
		if err != nil || count != 1 || got[0].UID != rich.UID {
			t.Errorf("关键词 %q 期望命中 rich，实际 (%d, %d, %v)", kw, len(got), count, err)
		}
	}

	// 4. 不误匹配 JSON 键名、样式枚举或附件 base64 数据
	for _, noise := range []string{"fontFamily", "rounded-rect", "SElEREVOX0JBU0U2NA"} {
		got, count, err := svc.List(ctx, 1, noise, domain.MapSortUpdated, 1, 20)
		if err != nil || count != 0 || len(got) != 0 {
			t.Errorf("噪音词 %q 不应命中，实际 count=%d", noise, count)
		}
	}

	// 5. 标题命中且未在子内容重复出现时，仍命中导图且不重复显示同标题片段
	items, total, err = svc.List(ctx, 1, "普通笔记", domain.MapSortUpdated, 1, 20)
	if err != nil || total != 1 || items[0].UID != other.UID {
		t.Fatalf("标题搜索 = (%d, %d, %v)", len(items), total, err)
	}
	if items[0].MatchSnippet != "" {
		t.Errorf("仅标题命中时 MatchSnippet 应为空，实际 %q", items[0].MatchSnippet)
	}
}

func TestTrashLifecycle(t *testing.T) {
	svc, _ := newMapService(t, nil)
	created, err := svc.Create(context.Background(), 1, CreateMapInput{Document: validDoc(t, "x")})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}

	if err := svc.Delete(context.Background(), created.UID, 1); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	if _, err := svc.Get(context.Background(), created.UID, 1); codeOf(t, err) != apperr.CodeMapNotFound {
		t.Error("删除后应该读不到")
	}
	trashed, total, err := svc.ListTrash(context.Background(), 1, 1, 20)
	if err != nil || len(trashed) != 1 || total != 1 {
		t.Fatalf("回收站 = %d 项（total %d, err %v）", len(trashed), total, err)
	}

	if _, err := svc.Restore(context.Background(), created.UID, 1); err != nil {
		t.Fatalf("Restore: %v", err)
	}
	if _, err := svc.Get(context.Background(), created.UID, 1); err != nil {
		t.Errorf("恢复后应该读得到: %v", err)
	}

	if err := svc.Delete(context.Background(), created.UID, 1); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	if err := svc.EmptyTrash(context.Background(), 1); err != nil {
		t.Fatalf("EmptyTrash: %v", err)
	}
	trashed, total, err = svc.ListTrash(context.Background(), 1, 1, 20)
	if err != nil || len(trashed) != 0 || total != 0 {
		t.Errorf("清空后回收站应为空，得到 %d 项", len(trashed))
	}
}

func TestSaveRejectsUnknownMap(t *testing.T) {
	svc, _ := newMapService(t, nil)
	_, err := svc.Save(context.Background(), "nope", 1, SaveMapInput{Version: 1, Document: validDoc(t, "x")})
	if code := codeOf(t, err); code != apperr.CodeMapNotFound {
		t.Errorf("code = %s，期望 %s", code, apperr.CodeMapNotFound)
	}
}

func TestNewMapServiceRequiresRepo(t *testing.T) {
	if _, err := NewMapService(MapServiceConfig{}); err == nil {
		t.Fatal("缺少仓储时应该报错")
	}
}

func TestMapErrorMapping(t *testing.T) {
	if got := mapMapError(nil); got != nil {
		t.Errorf("nil 应原样返回，得到 %v", got)
	}
	if code := apperr.From(mapMapError(domain.ErrNotFound)).Code; code != apperr.CodeMapNotFound {
		t.Errorf("code = %s", code)
	}
	if code := apperr.From(mapMapError(errors.New("boom"))).Code; code != apperr.CodeInternalError {
		t.Errorf("code = %s", code)
	}
}

// 零值 since 表示「从头开始」，不是参数错误：新装客户端的第一次同步没有游标。
// 早期这里返回 422，导致全新安装的第一次同步必定失败。
func TestListChangedAcceptsZeroSince(t *testing.T) {
	svc, _ := newMapService(t, nil)
	created, err := svc.Create(context.Background(), 1, CreateMapInput{Title: "图", Document: validDoc(t, "图")})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	changed, err := svc.ListChanged(context.Background(), 1, time.Time{})
	if err != nil {
		t.Fatalf("零值起点应当被接受: %v", err)
	}
	if len(changed) != 1 || changed[0].UID != created.UID {
		t.Fatalf("应当返回全部导图，实际 %d", len(changed))
	}
}
