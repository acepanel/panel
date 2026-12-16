package s3sdk

import (
	"context"
	"encoding/xml"
	"fmt"
	"iter"
	"net/http"
	"net/url"
	"time"
)

// Object 列举结果中的对象
type Object struct {
	Key          string
	Size         int64
	LastModified time.Time
	ETag         string
	StorageClass string
}

type listPage struct {
	objects    []Object
	truncated  bool
	nextMarker string
}

// List 返回自动翻页遍历 prefix 下对象的迭代器
func (c *S3) List(ctx context.Context, prefix, delimiter string) iter.Seq2[Object, error] {
	return func(yield func(Object, error) bool) {
		marker := ""
		for {
			page, err := c.listPage(ctx, prefix, delimiter, marker)
			if err != nil {
				yield(Object{}, err)
				return
			}
			for _, obj := range page.objects {
				if !yield(obj, nil) {
					return
				}
			}
			if !page.truncated || page.nextMarker == "" {
				return
			}
			marker = page.nextMarker
		}
	}
}

// listPage 用 V1 列举，部分兼容实现不支持 list-type=2
func (c *S3) listPage(ctx context.Context, prefix, delimiter, marker string) (listPage, error) {
	query := url.Values{}
	if prefix != "" {
		query.Set("prefix", prefix)
	}
	if delimiter != "" {
		query.Set("delimiter", delimiter)
	}
	if marker != "" {
		query.Set("marker", marker)
	}
	target := c.base
	if encoded := query.Encode(); encoded != "" {
		target += "?" + encoded
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, target, nil)
	if err != nil {
		return listPage{}, err
	}

	body, _, err := c.do(ctx, req, http.StatusOK) //nolint:bodyclose
	if err != nil {
		return listPage{}, err
	}

	var result struct {
		IsTruncated bool   `xml:"IsTruncated"`
		NextMarker  string `xml:"NextMarker"`
		Contents    []struct {
			Key          string `xml:"Key"`
			Size         int64  `xml:"Size"`
			LastModified string `xml:"LastModified"`
			ETag         string `xml:"ETag"`
			StorageClass string `xml:"StorageClass"`
		} `xml:"Contents"`
		CommonPrefixes []struct {
			Prefix string `xml:"Prefix"`
		} `xml:"CommonPrefixes"`
	}
	if err := xml.Unmarshal(body, &result); err != nil {
		return listPage{}, fmt.Errorf("s3: parse list response: %w", err)
	}

	page := listPage{truncated: result.IsTruncated, nextMarker: result.NextMarker}
	for _, o := range result.Contents {
		t, _ := time.Parse(time.RFC3339, o.LastModified)
		page.objects = append(page.objects, Object{
			Key:          o.Key,
			Size:         o.Size,
			LastModified: t,
			ETag:         o.ETag,
			StorageClass: o.StorageClass,
		})
	}
	// 缺少 NextMarker 时取本页字典序最大的键
	if page.truncated && page.nextMarker == "" {
		if n := len(result.Contents); n > 0 {
			page.nextMarker = result.Contents[n-1].Key
		}
		if n := len(result.CommonPrefixes); n > 0 {
			page.nextMarker = max(page.nextMarker, result.CommonPrefixes[n-1].Prefix)
		}
	}
	return page, nil
}
