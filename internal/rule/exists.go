package rule

import (
	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/validator"
	"gorm.io/gorm"
)

// exists 用法 exists:表,字段[,字段]，not 时为 not_exists
type exists struct {
	db  *gorm.DB
	t   *gotext.Locale
	not bool
}

func newExists(db *gorm.DB, t *gotext.Locale) *exists {
	return &exists{db: db, t: t}
}

func newNotExists(db *gorm.DB, t *gotext.Locale) *exists {
	return &exists{db: db, t: t, not: true}
}

func (r *exists) Signature() string {
	if r.not {
		return "not_exists"
	}
	return "exists"
}

func (r *exists) Message() string {
	if r.not {
		return r.t.Get("{field} already exists")
	}
	return r.t.Get("{field} does not exist")
}

func (r *exists) Validate(f *validator.Field) (bool, error) {
	rv := f.Reflect()
	if validator.IsEmptyValue(rv) {
		return true, nil
	}
	args := f.Attrs()
	if len(args) < 2 {
		return false, nil
	}

	val := rv.Interface()
	tableName := args[0]
	fieldNames := args[1:]

	query := r.db.Table(tableName).Where(fieldNames[0]+" = ?", val)
	for _, fieldName := range fieldNames[1:] {
		query = query.Or(fieldName+" = ?", val)
	}

	var count int64
	if err := query.Count(&count).Error; err != nil {
		return false, err
	}

	return (count == 0) == r.not, nil
}
